// 把本地演示分镜重新绘制成真正的视频文件（canvas + MediaRecorder）
// 画面：实拍/上传图 + 缓慢运镜 + 转场 + 标题 + 字幕 + 小黄车 + 进度条（纯净成片，不含抖音界面）
import { photo, captionParts, sceneMsList } from '../data/templates'

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm'
]

export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return ''
  return MIME_CANDIDATES.find(t => MediaRecorder.isTypeSupported(t)) || ''
}

const extOf = mime => (String(mime).startsWith('video/mp4') ? 'mp4' : 'webm')

function sizeFor(ratio) {
  if (ratio === '16:9') return [1280, 720]
  if (ratio === '1:1') return [960, 960]
  return [720, 1280]
}

/** 加载素材图：加载失败或超时都返回 null，绝不让导出停在“准备”阶段 */
function loadImage(url, timeout = 8000) {
  return new Promise(resolve => {
    if (!url) return resolve(null)
    let done = false
    const finish = value => { if (!done) { done = true; clearTimeout(timer); resolve(value) } }
    const timer = setTimeout(() => finish(null), timeout)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => finish(img)
    img.onerror = () => finish(null)
    img.src = url
  })
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawCover(ctx, img, W, H, zoom = 1, shift = 0) {
  if (!img) return
  const s = Math.max(W / img.width, H / img.height) * zoom
  const dw = img.width * s, dh = img.height * s
  const dx = (W - dw) / 2 + shift * W * 0.02
  const dy = (H - dh) / 2
  ctx.drawImage(img, dx, dy, dw, dh)
}

/** 字幕：把【重点】画成高亮色 */
function drawCaption(ctx, text, W, H, y) {
  const parts = captionParts(text)
  const fontSize = Math.round(W * 0.058)
  ctx.font = `bold ${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`
  ctx.textBaseline = 'middle'
  const space = fontSize * 0.06
  const widths = parts.map(p => ctx.measureText(p.t).width)
  const total = widths.reduce((a, b) => a + b, 0) + space * (parts.length - 1)
  let x = (W - total) / 2
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,.55)'
  ctx.shadowBlur = 10
  parts.forEach((p, i) => {
    if (p.hl) {
      ctx.fillStyle = '#ffe08a'
    } else {
      ctx.fillStyle = '#ffffff'
    }
    ctx.fillText(p.t, x, y)
    x += widths[i] + space
  })
  ctx.restore()
}

function wrapLines(ctx, text, maxWidth) {
  const lines = []
  let line = ''
  for (const ch of String(text)) {
    const next = line + ch
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = ch
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

function sceneAt(t, durs) {
  let start = 0
  for (let i = 0; i < durs.length; i++) {
    if (t < start + durs[i]) return { idx: i, local: Math.min(1, (t - start) / durs[i]) }
    start += durs[i]
  }
  const i = Math.max(0, durs.length - 1)
  return { idx: i, local: 1 }
}

function drawFrame(ctx, W, H, view, images, t, durs, total, mode = 'clean') {
  const scenes = view.scenes || []
  const { idx, local } = sceneAt(t, durs)
  const palette = Array.isArray(view.palette) ? view.palette : ['#cfdccf', '#7f9a84']
  const commerce = mode === 'commerce'

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, palette[0] || '#cfdccf')
  bg.addColorStop(1, palette[1] || '#7f9a84')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // 当前镜头缓慢推近 / 横移
  const zoom = 1.04 + local * 0.06
  const shift = (idx % 2 === 0 ? 1 : -1) * (local - 0.5) * 0.9
  drawCover(ctx, images[idx], W, H, zoom, shift)

  // 转场：上一镜头淡出
  if (local < 0.18 && idx > 0 && images[idx - 1]) {
    ctx.save()
    ctx.globalAlpha = 1 - local / 0.18
    drawCover(ctx, images[idx - 1], W, H, 1.08, 0)
    ctx.restore()
  }

  // 上下压暗，保证文字可读
  const top = ctx.createLinearGradient(0, 0, 0, H * 0.34)
  top.addColorStop(0, 'rgba(0,0,0,.58)')
  top.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = top
  ctx.fillRect(0, 0, W, H * 0.34)
  const bottom = ctx.createLinearGradient(0, H * 0.52, 0, H)
  bottom.addColorStop(0, 'rgba(0,0,0,0)')
  bottom.addColorStop(1, 'rgba(0,0,0,.78)')
  ctx.fillStyle = bottom
  ctx.fillRect(0, H * 0.52, W, H * 0.48)

  // 品牌水印（纯净成片不加水印，方便直接上传）
  if (commerce) {
    ctx.save()
    ctx.font = `${Math.round(W * 0.026)}px "Microsoft YaHei", sans-serif`
    ctx.fillStyle = 'rgba(255,255,255,.72)'
    ctx.textBaseline = 'top'
    ctx.fillText('乡韵智创 · AI 生成', W * 0.05, H * 0.035)
    ctx.restore()
  }

  // 大标题
  const headline = String(view.meta?.headline || view.meta?.name || '').split('\n').filter(Boolean)
  if (headline.length) {
    const fs = Math.round(W * 0.072)
    ctx.save()
    ctx.font = `bold ${fs}px "Microsoft YaHei", "PingFang SC", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(0,0,0,.6)'
    ctx.shadowBlur = 14
    let y = H * 0.11
    for (const line of headline.slice(0, 2)) {
      const lines = wrapLines(ctx, line, W * 0.8)
      for (const l of lines) {
        ctx.fillStyle = '#fff'
        ctx.fillText(l, W / 2, y)
        y += fs * 1.28
      }
    }
    ctx.restore()
  }

  // 字幕
  drawCaption(ctx, scenes[idx]?.caption || '', W, H, H * 0.705)

  // 小黄车 / 产地 / 进度条：仅“带货版”才画，纯净成片不出现平台元素
  const cart = commerce ? view.meta?.cart : null
  const loc = commerce ? view.meta?.loc : null
  let by = H * 0.80
  if (cart) {
    const fs = Math.round(W * 0.03)
    ctx.font = `bold ${fs}px "Microsoft YaHei", sans-serif`
    const label = cart.price ? `${cart.title}  ¥${cart.price}` : cart.title
    const tw = ctx.measureText(label).width
    const padX = fs * 1.0, h = fs * 2.1
    ctx.save()
    ctx.fillStyle = 'rgba(255,255,255,.94)'
    roundRect(ctx, W * 0.06, by, tw + padX * 2, h, h / 2)
    ctx.fill()
    ctx.fillStyle = '#1f3b2a'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, W * 0.06 + padX, by + h / 2)
    ctx.restore()
  }
  if (loc) {
    const fs = Math.round(W * 0.026)
    ctx.font = `${fs}px "Microsoft YaHei", sans-serif`
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,.38)'
    const label = `📍 ${loc}`
    const tw = ctx.measureText(label).width
    const padX = fs * 0.8, h = fs * 2.0
    const y = by - h - fs * 0.6
    roundRect(ctx, W * 0.06, y, tw + padX * 2, h, h / 2)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, W * 0.06 + padX, y + h / 2)
    ctx.restore()
  }

  // 底部进度条：仅带货版
  if (commerce) {
    const barY = H - Math.round(H * 0.008)
    ctx.fillStyle = 'rgba(255,255,255,.28)'
    ctx.fillRect(0, barY, W, H - barY)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, barY, W * Math.min(1, t / total), H - barY)
  }
}

/**
 * 渲染并录制成本地视频文件。
 * 进度 = 真实录制时间 / 总时长（准备 0-4%，逐帧 4-94%，编码收尾 95-99%，完成 100）。
 * 用 setTimeout 驱动而不是 requestAnimationFrame：窗口被遮挡/最小化时 rAF 会暂停，
 * 进度就会永久停在某个百分比；同时每条 setTimeout 之间都让出主线程，不阻塞预览播放。
 * @returns {{blob: Blob, mime: string, ext: string}}
 */
export async function renderVideo(view, { onProgress, onPhase, signal, mode = 'clean' } = {}) {
  const mime = pickMime()
  if (!mime) throw new Error('当前环境不支持视频录制')
  const scenes = Array.isArray(view.scenes) ? view.scenes : []
  // 与预览/播放器使用同一张镜头时长表：长文案多停一点，总时长与所选一致
  const durs = sceneMsList(view.duration, scenes).map(ms => ms / 1000)
  const total = Math.max(3, durs.reduce((a, b) => a + b, 0))
  const [W, H] = sizeFor(view.ratio)
  const FPS = 30
  const phase = name => { try { onPhase?.(name) } catch {} }
  // 进度只增不减，最多到 99，避免抖动；100 留到 Blob 真正生成之后
  let lastPct = 0
  const report = pct => {
    const p = Math.min(99, Math.max(lastPct, Math.round(pct)))
    if (p === lastPct) return
    lastPct = p
    try { onProgress?.(p) } catch {}
  }

  phase('准备素材')
  report(1)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  // 图生视频的 still 镜头优先用镜头自带的上传图（多图时各镜头不同），旧记录回退作品封面
  const images = await Promise.all(scenes.map(s => loadImage(s.still ? (s.img || view.image) : photo(s.img))))
  if (signal?.aborted) throw new Error('已取消')
  report(4)

  const stream = canvas.captureStream(FPS)
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 })
  const chunks = []
  let recError = null
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data) }
  rec.onerror = e => { recError = new Error(`编码失败：${e?.error?.message || '录制器异常'}`) }
  const stopped = new Promise(resolve => { rec.onstop = () => resolve() })
  let frameTimer = null, hardTimer = null

  try {
    drawFrame(ctx, W, H, view, images, 0, durs, total, mode)
    rec.start(1000)
    phase('逐帧渲染')
    report(5)

    const started = performance.now()
    await new Promise((resolve, reject) => {
      const clear = () => { clearTimeout(frameTimer); clearTimeout(hardTimer) }
      const fail = err => { clear(); reject(err) }
      // 兜底：渲染 + 编码最多允许 总时长 + 30 秒，超时给明确错误而不是无限等待
      hardTimer = setTimeout(() => fail(new Error('导出超时，请重试（可保持窗口可见）')), (total + 30) * 1000)
      const tick = () => {
        if (signal?.aborted) return fail(new Error('已取消'))
        if (recError) return fail(recError)
        const t = Math.min(total, (performance.now() - started) / 1000)
        drawFrame(ctx, W, H, view, images, t, durs, total, mode)
        report(5 + (t / total) * 89)
        if (t >= total) { clear(); return resolve() }
        // setTimeout 30fps：每条回调之间让出主线程，播放器/界面不会被独占
        frameTimer = setTimeout(tick, Math.round(1000 / FPS))
      }
      tick()
    })

    phase('编码收尾')
    report(95)
    await new Promise(r => setTimeout(r, 150))
    let stopTimer = null
    try {
      if (rec.state !== 'inactive') rec.stop()
      await Promise.race([
        stopped,
        new Promise((_, reject) => { stopTimer = setTimeout(() => reject(new Error('编码收尾超时，请重试')), 15000) })
      ])
    } finally {
      clearTimeout(stopTimer)
    }
  } finally {
    clearTimeout(frameTimer)
    clearTimeout(hardTimer)
    if (rec.state !== 'inactive') { try { rec.stop() } catch {} }
    stream.getTracks().forEach(t => { try { t.stop() } catch {} })
    // 主动释放画布显存，避免连续导出累积占用
    canvas.width = 0
    canvas.height = 0
  }

  const blob = new Blob(chunks, { type: mime })
  if (!blob.size) throw new Error('录制结果为空，请重试')
  phase('完成')
  try { onProgress?.(100) } catch {}
  return { blob, mime, ext: extOf(mime) }
}
