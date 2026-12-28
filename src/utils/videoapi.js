// 用用户接入的 API 真实生成视频（异步任务：提交 → 轮询 → 拿视频地址）
// 目前支持：火山方舟 Seedance、MiniMax 海螺、以及返回 { id } + { status, url } 的通用视频接口
import { apiBase, request } from './llm.js'

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  signal?.throwIfAborted()
  function cancel() {
    clearTimeout(timer)
    reject(new DOMException('已取消', 'AbortError'))
  }
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', cancel)
    resolve()
  }, ms)
  signal?.addEventListener('abort', cancel, { once: true })
})

export function videoCapability(cfg) {
  if (!cfg?.baseUrl || !cfg?.apiKey) return { supported: false, label: '未接入 API' }
  const base = apiBase(cfg)
  const model = String(cfg.model || '').toLowerCase()
  if (/^https?:\/\/api\.openai\.com(?:[:/]|$)/i.test(base)) {
    return { supported: false, label: '此地址不支持视频任务' }
  }
  if (/seedance|doubao[-\w]*video/.test(model) || (/volces\.com/.test(base) && /^(ep-)|t2v|i2v/.test(model))) {
    return { supported: true, provider: 'ark', label: '火山方舟 · Seedance', seconds: [5, 10] }
  }
  if (/hailuo|海螺|minimax.*video|^video-01/.test(model)) {
    return { supported: true, provider: 'minimax', label: 'MiniMax · 海螺', seconds: /^video-01/.test(model) ? [6] : [6, 10] }
  }
  if (/sora|video-1/.test(model)) {
    return { supported: true, provider: 'generic', label: '兼容视频接口', seconds: [4, 8, 12] }
  }
  return { supported: false, label: '未识别为支持的视频模型' }
}

function phaseText(status = '') {
  const s = String(status).toLowerCase()
  if (!s) return '处理中…'
  if (/queue|pending|submitted|排队/.test(s)) return '任务排队中…'
  if (/run|process|generat|生成|processing/.test(s)) return '正在生成画面…'
  if (/success|succeed|complete|done|完成/.test(s)) return '正在取回视频…'
  return `处理中（${status}）`
}

const isDone = s => /^(success|successful|succeeded|completed?|done|完成)$/i.test(String(s))
const isFail = s => /fail|error|cancel/i.test(String(s))

/**
 * 生成一段真实视频，返回可播放的视频地址
 * @param {object} cfg 自定义 API 配置
 * @param {{prompt:string, image?:string, ratio?:string, duration?:string}} input
 * @param {{onStatus?:Function, signal?:AbortSignal}} opts
 */
export async function generateRealVideo(cfg, { prompt, image, ratio = '9:16', duration }, { onStatus = () => {}, signal } = {}) {
  signal?.throwIfAborted()
  const cap = videoCapability(cfg)
  if (!cap.supported) throw new Error(cap.label)
  const sec = parseInt(duration ?? cap.seconds[0], 10)
  if (!cap.seconds.includes(sec)) throw new Error('当前视频接口可选时长为 ' + cap.seconds.join('、') + ' 秒')
  const text = [
    String(prompt || '').trim(),
    `画面比例 ${ratio}，时长约 ${sec} 秒；真实实拍质感，镜头稳定，主体清晰`
  ].filter(Boolean).join('\n')

  if (cap.provider === 'ark') return arkVideo(cfg, { text, image, ratio, sec, onStatus, signal })
  if (cap.provider === 'minimax') return minimaxVideo(cfg, { text, image, sec, onStatus, signal })
  return genericVideo(cfg, { text, image, sec, ratio, onStatus, signal })
}

async function poll(fetchStatus, { onStatus, signal, timeoutMs = 10 * 60 * 1000, intervalMs = 5000 }) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError')
    const st = await fetchStatus()
    signal?.throwIfAborted()
    onStatus({ phase: st.status || '', message: phaseText(st.status), elapsed: Date.now() - started })
    if (isFail(st.status)) throw new Error(st.message || '视频生成失败')
    if (st.url) return st.url
    if (isDone(st.status)) {
      if (st.fileId) return null
      throw new Error('任务已完成，但没有返回视频地址或文件 ID')
    }
    await sleep(intervalMs, signal)
  }
  throw new Error('视频生成超时（超过 10 分钟），请稍后重试')
}

// —— 火山方舟 Seedance ——
async function arkVideo(cfg, { text, image, ratio, sec, onStatus, signal }) {
  const content = [{ type: 'text', text: `${text} --ratio ${ratio} --duration ${sec}` }]
  if (image) content.push({ type: 'image_url', image_url: { url: image } })

  onStatus({ phase: 'submitting', message: '正在提交视频任务…' })
  const created = await request(cfg, '/contents/generations/tasks', {
    method: 'POST',
    payload: { model: cfg.model, content },
    signal, timeout: 60000
  })
  const id = created?.id || created?.task_id || created?.data?.id
  if (!id) throw new Error('视频接口没有返回任务 ID')

  return poll(async () => {
    const d = await request(cfg, `/contents/generations/tasks/${encodeURIComponent(id)}`, { method: 'GET', signal, timeout: 30000 })
    return {
      status: d?.status || d?.data?.status,
      url: d?.content?.video_url || d?.result?.video_url || d?.video_url || d?.data?.content?.video_url,
      message: d?.error?.message
    }
  }, { onStatus, signal })
}

// —— MiniMax 海螺 ——
async function minimaxVideo(cfg, { text, image, sec, onStatus, signal }) {
  const payload = {
    model: cfg.model || 'MiniMax-Hailuo-02',
    prompt: text,
    duration: sec,
    resolution: sec === 10 ? '768P' : '1080P'
  }
  if (image) payload.first_frame_image = image

  onStatus({ phase: 'submitting', message: '正在提交视频任务…' })
  const created = await request(cfg, '/video_generation', { method: 'POST', payload, signal, timeout: 60000 })
  const id = created?.task_id || created?.data?.task_id
  if (!id) throw new Error('MiniMax 没有返回 task_id')

  let fileId = ''
  const url = await poll(async () => {
    const d = await request(cfg, `/query/video_generation?task_id=${encodeURIComponent(id)}`, { method: 'GET', signal, timeout: 30000 })
    const status = d?.status || d?.data?.status
    fileId = d?.file_id || d?.data?.file_id || fileId
    return { status, fileId, url: d?.download_url || d?.data?.download_url, message: d?.base_resp?.status_msg }
  }, { onStatus, signal })
  if (url) return url

  onStatus({ phase: 'fetching', message: '正在取回视频…' })
  const file = await request(cfg, `/files/retrieve?file_id=${encodeURIComponent(fileId)}`, { method: 'GET', signal, timeout: 30000 })
  const download = file?.file?.download_url || file?.data?.file?.download_url
  if (!download) throw new Error('取回视频失败：没有 download_url')
  return download
}

// —— 通用：POST {base}/videos → { id }，GET {base}/videos/{id} → { status, url } ——
async function genericVideo(cfg, { text, image, sec, ratio, onStatus, signal }) {
  const size = ratio === '16:9' ? '1280x720' : ratio === '1:1' ? '1024x1024' : '720x1280'
  onStatus({ phase: 'submitting', message: '正在提交视频任务…' })
  const created = await request(cfg, '/videos', { method: 'POST', payload: { model: cfg.model, prompt: text, size, seconds: String(sec), input_reference: image || undefined }, signal, timeout: 60000 })
  const id = created?.id || created?.task_id
  if (!id) throw new Error('视频接口没有返回任务 ID')

  return poll(async () => {
    const d = await request(cfg, `/videos/${encodeURIComponent(id)}`, { method: 'GET', signal, timeout: 30000 })
    return { status: d?.status, url: d?.url || d?.video_url || d?.output?.url, message: d?.error?.message }
  }, { onStatus, signal })
}
