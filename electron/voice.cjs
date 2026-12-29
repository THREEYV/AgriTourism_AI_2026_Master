// 配音合成（主进程）：视频模型只出无声画面，配音由我们按字幕逐条合成，再用 ffmpeg 合成一个带声音的成片。
// 这样画面里不会出现模型自己编的口播字幕，字幕永远只有我们叠加的一套，并且和配音逐句对齐。
//
// 流程：
//   1. 每条字幕单独调一次语音合成（MiniMax t2a_v2 或 OpenAI 兼容 /audio/speech），得到每句的时长；
//   2. 按视频时长排时间轴：句间留白、整体过长时统一加速（最多 1.5 倍），仍超出的句子丢弃；
//   3. ffmpeg：画面直接复制（不重编码），配音按时间轴拼接、不足部分补静音，-shortest 以视频时长为准。
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { spawn } = require('node:child_process')

const LEAD = 0.3          // 开头留白（秒）
const TAIL = 0.3          // 结尾留白
const MIN_GAP = 0.25      // 句间最少停顿
const MAX_TEMPO = 1.5     // 最多加速到 1.5 倍

function run(bin, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true })
    let err = ''
    p.stderr.on('data', d => { err += d.toString() })
    p.on('error', reject)
    p.on('close', code => (code === 0 ? resolve(err) : reject(new Error(`ffmpeg 失败（${code}）：${err.slice(-400)}`))))
  })
}

/** 用 ffmpeg 读媒体时长（秒） */
async function probeDuration(ffmpeg, file) {
  const err = await new Promise(resolve => {
    const p = spawn(ffmpeg, ['-hide_banner', '-protocol_whitelist', 'file', '-f', file.endsWith('.mp3') ? 'mp3' : 'mov', '-i', file], { windowsHide: true })
    let s = ''
    p.stderr.on('data', d => { s += d.toString() })
    p.on('close', () => resolve(s))
    p.on('error', () => resolve(''))
  })
  const m = err.match(/Duration:\s*(\d+):(\d+):([\d.]+)/)
  return m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 0
}

// 只按「地址」判断是不是 MiniMax 官方：服务商名字选 MiniMax、地址却是聚合网关（如 token01 / New API）时，
// 网关只有 OpenAI 兼容的 /audio/speech，没有 /t2a_v2（之前 404 就是这个原因）
const isMiniMaxOfficial = base => /(^|\/\/|\.)api\.minimaxi?\.(com|chat|io)/i.test(base)

/** 候选接口：同一协议也尝试「带 /v1」和「不带 /v1」两种写法，404/405 时自动换下一个 */
function candidates(base, protocol) {
  const b = String(base || '').replace(/\/+$/, '')
  const hasVer = /\/v\d+$/i.test(b)
  const openai = [`${b}/audio/speech`]
  if (!hasVer) openai.push(`${b}/v1/audio/speech`)
  const mm = [hasVer ? `${b}/t2a_v2` : `${b}/v1/t2a_v2`]
  const tag = (list, kind) => list.map(url => ({ url, kind }))
  if (protocol === 'minimax') return tag(mm, 'minimax')
  if (protocol === 'openai') return tag(openai, 'openai')
  return isMiniMaxOfficial(b) ? [...tag(mm, 'minimax'), ...tag(openai, 'openai')] : [...tag(openai, 'openai'), ...tag(mm, 'minimax')]
}

/** 合成一句配音，返回 mp3 Buffer */
async function tts({ base, apiKey, model, voice, protocol = 'auto' }, text) {
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
  const tried = []
  for (const c of candidates(base, protocol)) {
    const body = c.kind === 'minimax'
      ? {
          model, text, stream: false,
          voice_setting: { voice_id: voice, speed: 1, vol: 1, pitch: 0 },
          audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 }
        }
      : { model, input: text, voice, response_format: 'mp3' }
    let res
    try {
      res = await fetch(c.url, { signal: AbortSignal.timeout(60000), method: 'POST', headers, body: JSON.stringify(body) })
    } catch (e) {
      tried.push(`${c.url}（网络错误）`)
      continue
    }
    // 接口不存在：换下一个候选
    if (res.status === 404 || res.status === 405) { tried.push(`${c.url}（${res.status}）`); continue }
    const type = String(res.headers.get('content-type') || '')
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      let msg = t
      try { const j = JSON.parse(t); msg = j?.error?.message || j?.message || j?.base_resp?.status_msg || t } catch {}
      throw new Error(`语音合成失败（${res.status}）：${String(msg).slice(0, 200)}　接口：${c.url}`)
    }
    if (c.kind === 'minimax' || type.includes('json')) {
      const j = await res.json().catch(() => ({}))
      const code = j?.base_resp?.status_code
      if (code && code !== 0) throw new Error(`语音合成失败：${j?.base_resp?.status_msg || code}　接口：${c.url}`)
      const data = j?.data?.audio || j?.audio
      if (!data) throw new Error(`语音合成没有返回音频　接口：${c.url}`)
      return /^[0-9a-f]+$/i.test(data.slice(0, 64)) ? Buffer.from(data, 'hex') : Buffer.from(data, 'base64')
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 200) throw new Error(`语音合成返回的音频为空　接口：${c.url}`)
    return buf
  }
  throw new Error(`语音合成接口不存在（404），已尝试：${tried.join('、')}。请确认该地址支持语音合成，或在模型服务中心改「接口协议」`)
}

/** 排时间轴：返回每句的开始时间、播放时长，以及统一的加速倍数 */
function plan(durs, videoDur) {
  const n = durs.length
  const avail = Math.max(1, videoDur - LEAD - TAIL)
  const need = durs.reduce((a, b) => a + b, 0) + MIN_GAP * Math.max(0, n - 1)
  const tempo = need > avail ? Math.min(MAX_TEMPO, need / avail) : 1
  const played = durs.map(d => d / tempo)
  const total = played.reduce((a, b) => a + b, 0)
  // 时间充裕时把剩余时间平均分到句间，字幕节奏更舒展（单句停顿最多 1.2 秒）
  const gap = n > 1 ? Math.min(1.2, Math.max(MIN_GAP, (avail - total) / (n - 1))) : 0
  const items = []
  let t = LEAD
  for (let i = 0; i < n; i++) {
    if (t + played[i] > videoDur - 0.1) break      // 放不下的句子不要，避免被截断成半句
    items.push({ i, start: t, len: played[i] })
    t += played[i] + gap
  }
  return { tempo, items }
}

/**
 * @param {{ffmpeg:string, outDir:string, videoUrl:string, captions:string[], tts:{base:string, apiKey:string, model:string, voice:string}, fileName:string}} opt
 * @returns {Promise<{file:string, timeline:{start:number,end:number,text:string,index:number}[], tempo:number, duration:number}>}
 */
async function composeVoicedVideo(opt) {
  const { ffmpeg, outDir, videoUrl, captions, fileName } = opt
  const texts = (captions || []).map(c => String(c || '').replace(/[【】#]/g, '').trim()).filter(Boolean)
  if (!texts.length) throw new Error('没有可配音的字幕')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'xy-voice-'))
  try {
    // 1) 下载无声视频
    const vFile = path.join(work, 'video.mp4')
    if (/^https?:/i.test(videoUrl)) {
      const res = await fetch(videoUrl, { signal: AbortSignal.timeout(120000) })
      if (!res.ok) throw new Error(`下载视频失败（${res.status}）`)
      fs.writeFileSync(vFile, Buffer.from(await res.arrayBuffer()))
    } else {
      throw Error('配音需要有效的视频下载地址')
    }
    const videoDur = await probeDuration(ffmpeg, vFile)
    if (!videoDur) throw new Error('无法读取视频时长')

    // 2) 逐句合成配音
    const segs = []
    for (let i = 0; i < texts.length; i++) {
      const f = path.join(work, `s${i}.mp3`)
      fs.writeFileSync(f, await tts(opt.tts, texts[i]))
      segs.push({ file: f, dur: await probeDuration(ffmpeg, f) })
    }
    const { tempo, items } = plan(segs.map(s => s.dur), videoDur)
    if (!items.length) throw new Error('视频太短，放不下配音')

    // 3) 拼接：每句先变速、统一格式，再按时间轴用静音隔开，最后补静音到视频结尾
    const args = ['-y', '-hide_banner', '-protocol_whitelist', 'file', '-f', 'mov', '-i', vFile]
    items.forEach(it => args.push('-protocol_whitelist', 'file', '-f', 'mp3', '-i', segs[it.i].file))
    const parts = []
    const chain = []
    let cursor = 0
    items.forEach((it, k) => {
      const silence = Math.max(0, it.start - cursor)
      if (silence > 0.01) {
        parts.push(`anullsrc=r=44100:cl=mono,atrim=duration=${silence.toFixed(3)}[z${k}]`)
        chain.push(`[z${k}]`)
      }
      const tempoF = tempo !== 1 ? `atempo=${tempo.toFixed(3)},` : ''
      parts.push(`[${k + 1}:a]${tempoF}aformat=sample_rates=44100:channel_layouts=mono[a${k}]`)
      chain.push(`[a${k}]`)
      cursor = it.start + it.len
    })
    parts.push(`${chain.join('')}concat=n=${chain.length}:v=0:a=1,apad[aout]`)
    const out = path.join(outDir, fileName)
    fs.mkdirSync(outDir, { recursive: true })
    args.push(
      '-filter_complex', parts.join(';'),
      '-map', '0:v:0', '-map', '[aout]',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
      '-t', videoDur.toFixed(3), '-movflags', '+faststart',
      out
    )
    await run(ffmpeg, args)

    // 字幕时间轴：每句从开口开始显示，持续到下一句开口（最后一句到视频结束）
    const timeline = items.map((it, k) => ({
      index: it.i,
      text: texts[it.i],
      start: Math.round(it.start * 100) / 100,
      end: Math.round((k + 1 < items.length ? items[k + 1].start : videoDur) * 100) / 100
    }))
    return { file: out, timeline, tempo, duration: videoDur }
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true }) } catch {}
  }
}

/** 模型服务中心「测试」：合成一句试听，返回音频时长（秒）和 mp3 数据 */
async function testTts(ffmpeg, cfg, text = '你好，欢迎使用乡韵智创配音。') {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'xy-tts-'))
  try {
    const buf = await tts(cfg, text)
    const f = path.join(work, 't.mp3')
    fs.writeFileSync(f, buf)
    const sec = await probeDuration(ffmpeg, f)
    return { sec, bytes: buf.length, audio: buf.toString('base64') }
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true }) } catch {}
  }
}

module.exports = { composeVoicedVideo, testTts, plan, probeDuration }
