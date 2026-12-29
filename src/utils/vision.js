// 上传图片品类识别（纯前端）：
// 1) 先看用户的画面描述，再看文件名里的品类词（文字线索更明确）；
// 2) 没有文字线索时看图片主色相，只作为“建议”返回，不自动套用；
// 3) 都判断不了就返回空品类，由用户手动确认，避免硬套“时令鲜货”素材。
// 只用基础品类识别：细分品种（西湖龙井等）共用素材与色调，不参与识图
import { baseProducts as products } from '../data/products'

const norm = s => String(s || '').toLowerCase()

function hueDistance(a, b) {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const remote = typeof source === 'string'
    const url = remote ? source : URL.createObjectURL(source)
    const img = new Image()
    img.onload = () => { if (!remote) URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { if (!remote) URL.revokeObjectURL(url); reject(new Error('图片解码失败')) }
    img.src = url
  })
}

/** 取画面中心 70% 区域的主色相（0-360），太灰/太暗/没颜色时返回 null */
async function dominantHue(file) {
  const img = await loadImage(file)
  const N = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = N
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const sw = img.width * 0.7, sh = img.height * 0.7
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, N, N)
  const { data } = ctx.getImageData(0, 0, N, N)

  const bins = new Float64Array(36) // 每 10° 一个桶
  let colored = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    const l = (max + min) / 2
    const d = max - min
    if (d < 0.1 || l < 0.12 || l > 0.94) continue
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (s < 0.28) continue
    let h
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
    bins[Math.floor(h / 10) % 36] += s
    colored++
  }
  if (colored < 60) return null

  let peak = 0
  for (let i = 1; i < 36; i++) if (bins[i] > bins[peak]) peak = i

  // 峰值附近做“环形”平均：±2 个桶，角度相对峰值展开，
  // 这样 0°/360° 附近的红色（苹果）不会被平均成偏黄绿
  const peakAngle = peak * 10 + 5
  let sx = 0, sy = 0, weight = 0
  for (let k = -2; k <= 2; k++) {
    const i = (peak + k + 36) % 36
    const w = bins[i]
    if (!w) continue
    const rel = ((i * 10 + 5 - peakAngle) * Math.PI) / 180
    sx += Math.cos(rel) * w
    sy += Math.sin(rel) * w
    weight += w
  }
  if (!weight) return null
  const delta = (Math.atan2(sy, sx) * 180) / Math.PI
  return (peakAngle + delta + 360) % 360
}

// 色相距离阈值：<=STRONG 视为可信识别，可直接回填品类；
// STRONG..WEAK 之间只作为低置信候选，交给用户一键确认；
// 超过 WEAK 说明图片主色与本地农产品目录都不接近，不再硬套。
const STRONG_HUE = 22
const WEAK_HUE = 50

/**
 * 识别上传图片对应的农产品
 * 返回结构：
 * - id：可直接回填的品类（文字命中或颜色高置信）
 * - guess：低置信候选品类，需用户确认后才回填
 * - confidence：0-1，文字命中最高，颜色按色相距离衰减
 * - code：失败原因，供 UI 区分「没拿到线索 / 映射不到品类 / 不像农产品」
 * @param {File} file 用户上传的图片
 * @param {string} hint 画面动态描述等文本线索
 * @returns {Promise<{id: string, by: 'text'|'color'|'fallback', guess?: string, confidence?: number, code?: 'no-signal'|'unmapped'|'not-product'}>}
 */
export async function detectProduct(file, hint = '') {
  const name = typeof file === 'string' ? '' : String(file?.name || '')
  const byHint = products.find(p => p.keywords.some(k => norm(hint).includes(k)))
  if (byHint) return { id: byHint.id, by: 'text', confidence: 0.96 }
  const byName = products.find(p => p.keywords.some(k => norm(name).includes(k)))
  if (byName) return { id: byName.id, by: 'text', confidence: 0.96 }

  let hue = null
  try { hue = await dominantHue(file) } catch { hue = null }
  // 无法解码 / 画面太灰太暗，没拿到可用颜色线索
  if (hue == null) return { id: '', by: 'fallback', code: 'no-signal' }

  let best = null, bestD = Infinity
  for (const p of products) {
    if (p.hue == null) continue
    const d = hueDistance(hue, p.hue)
    if (d < bestD) { bestD = d; best = p }
  }
  if (best && bestD <= STRONG_HUE) {
    // 越接近该品类主色，置信度越高（0° → 92%，22° → 74%）
    return { id: best.id, by: 'color', guess: best.id, confidence: Math.round(92 - bestD * 0.85) / 100 }
  }
  if (best && bestD <= WEAK_HUE) {
    // 有候选但颜色偏差较大：只提示，不自动应用
    return { id: '', by: 'color', guess: best.id, confidence: Math.round(74 - (bestD - STRONG_HUE) * 1.3) / 100 }
  }
  // 提取到主色，但和目录里的品类都不接近：区分「映射不到」与「不像农产品」
  return { id: '', by: 'fallback', code: bestD > 90 ? 'not-product' : 'unmapped' }
}
