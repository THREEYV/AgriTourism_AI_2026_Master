// 视频画面文字检测：判断生成出来的视频里是否已经自带字幕/花字
// 用途：如果视频模型自己烧了字，就不要再叠加一层字幕，避免出现两份字幕。
//
// 实现思路（纯前端、无需额外依赖）：
// 1) 把 <video> 抽帧到 canvas；
// 2) 转灰度，在「上 / 下」两条常见字幕带里找「高对比小块」——
//    烧进画面的字幕通常是白字黑边，表现为大量近白像素紧贴近黑像素；
// 3) 对比达到阈值即判定“画面自带文字”。
//
// 注意：跨域视频会让 canvas 变成 tainted，读像素会抛 SecurityError。
// 这种情况视为“无法检测”，由调用方按保守策略处理（按无字处理）。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

/** 抽一帧到离屏 canvas，返回 ImageData；失败返回 null */
function grabFrame(video, time) {
  try {
    const w = video.videoWidth || 0
    const h = video.videoHeight || 0
    if (!w || !h) return null
    // 缩到小图足够判断，省内存也更快
    const scale = Math.min(1, 480 / w)
    const cw = Math.round(w * scale)
    const ch = Math.round(h * scale)
    const canvas = document.createElement('canvas')
    canvas.width = cw
    canvas.height = ch
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(video, 0, 0, cw, ch)
    return { data: ctx.getImageData(0, 0, cw, ch).data, w: cw, h: ch }
  } catch {
    return null
  }
}

/**
 * 在指定纵向区间内统计「像文字的行」占比（导出便于单测）
 * 白字黑边的字幕：同一行里会反复出现「亮笔画紧贴暗描边」的小段，
 * 一行里出现很多段（≥ minRuns）才算文字行；人物轮廓、白衣服边缘每行只有 1~2 段，不会误判。
 */
export function textDensity(frame, yFrom, yTo, { minRuns = 6 } = {}) {
  const { data, w, h } = frame
  const y0 = Math.floor(h * yFrom)
  const y1 = Math.floor(h * yTo)
  const g = (x, y) => {
    const j = (y * w + x) * 4
    return data[j] * 0.299 + data[j + 1] * 0.587 + data[j + 2] * 0.114
  }
  let texty = 0
  const rows = Math.max(1, y1 - y0)
  for (let y = y0; y < y1; y++) {
    let runs = 0
    let inRun = false
    for (let x = 2; x < w - 2; x++) {
      let hit = false
      if (g(x, y) > 200) {
        let dark = 0
        for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
          const nx = clamp(x + dx, 0, w - 1)
          const ny = clamp(y + dy, 0, h - 1)
          if (g(nx, ny) < 80) dark++
        }
        hit = dark >= 1
      }
      if (hit && !inRun) runs++
      inRun = hit
    }
    if (runs >= minRuns) texty++
  }
  return texty / rows
}

/**
 * 检测视频画面是否自带文字/字幕
 * @param {string} url 视频地址
 * @param {{samples?: number, timeout?: number}} opts
 * @returns {Promise<{hasText:boolean, spans:number[][], confidence:number, checked:boolean, reason?:string}>}
 * spans：画面自带文字的时间段（秒），叠加字幕只在这些时间段让位
 */
export async function detectVideoText(url, opts = {}) {
  const first = await detectOnce(url, opts)
  if (first.checked || !/^https?:/i.test(String(url))) return first
  // 远端视频没有 CORS 头 → canvas 被污染。改走本地代理把视频拉成同源 blob 再检测。
  try {
    const r = await fetch(`http://127.0.0.1:8787/__media?u=${encodeURIComponent(url)}`)
    if (!r.ok) return first
    const blobUrl = URL.createObjectURL(await r.blob())
    try { return await detectOnce(blobUrl, opts) } finally { URL.revokeObjectURL(blobUrl) }
  } catch {
    return first
  }
}

async function detectOnce(url, { timeout = 12000, maxSamples = 36, minStep = 0.4 } = {}) {
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url

  const cleanup = () => {
    try { video.pause() } catch {}
    video.removeAttribute('src')
    video.load()
  }

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), timeout)
      const done = () => { clearTimeout(timer); resolve() }
      video.addEventListener('loadeddata', done, { once: true })
      video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('load-error')) }, { once: true })
    })

    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5
    // 全程均匀抽帧：模型常常只在开头或中段烧字，只抽 3 帧会把“局部有字”判成“整条有字”
    const step = Math.max(minStep, dur / maxSamples)
    const times = []
    for (let t = step / 2; t < dur; t += step) times.push(Math.min(t, Math.max(0, dur - 0.05)))

    // 阈值：任一字幕带里「文字行」占比 ≥ 4% 视为该帧有字（人脸/衣服/叶子实测为 0）
    const THRESHOLD = 0.04
    const hits = []
    let best = 0
    let anyFrame = false
    for (const t of times) {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 3000)
        const onSeeked = () => { clearTimeout(timer); resolve() }
        video.addEventListener('seeked', onSeeked, { once: true })
        try { video.currentTime = t } catch { clearTimeout(timer); resolve() }
      })
      const frame = grabFrame(video, t)
      if (!frame) continue
      anyFrame = true
      // 上 / 中 / 下三条带都查：模型烧的字可能出现在任意位置
      const score = Math.max(
        textDensity(frame, 0.05, 0.35),
        textDensity(frame, 0.35, 0.62),
        textDensity(frame, 0.62, 0.95)
      )
      best = Math.max(best, score)
      hits.push({ t, on: score >= THRESHOLD })
    }

    if (!anyFrame) return { hasText: false, spans: [], confidence: 0, checked: false, reason: 'canvas-blocked' }

    // 连续命中的帧合并成时间段，前后各留半个采样间隔
    const spans = []
    for (const h of hits) {
      if (!h.on) continue
      const a = Math.max(0, h.t - step / 2), b = Math.min(dur, h.t + step / 2)
      const last = spans[spans.length - 1]
      if (last && a - last[1] <= step * 0.6) last[1] = b
      else spans.push([a, b])
    }
    const round = x => Math.round(x * 100) / 100
    return {
      hasText: spans.length > 0,
      spans: spans.map(([a, b]) => [round(a), round(b)]),
      duration: round(dur),
      confidence: Number(best.toFixed(4)),
      checked: true
    }
  } catch (e) {
    return { hasText: false, spans: [], confidence: 0, checked: false, reason: e.message || 'error' }
  } finally {
    cleanup()
  }
}
