<script setup>
// 统一的视频创作模块：助农 / 文旅 / AI 视频工厂共用
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { Clapperboard, ImagePlus, Type, WandSparkles, Trash2, Heart, CheckCircle2, ChevronRight, ChevronDown, Check, LoaderCircle, Music, Lightbulb, Play, Sparkles, Info, PlugZap } from 'lucide-vue-next'
import MockPlayer from './MockPlayer.vue'
import VideoCover from './VideoCover.vue'
import VideoPlayerModal from './VideoPlayerModal.vue'
import VideoProgress from './VideoProgress.vue'
import { templates as allTemplates, videoView, plain, statsOf, photo, tplCover, sceneMsList, titleFromPrompt, templatePlaceholders, fillHeadline, templateBeats } from '../data/templates'
import { credits } from '../data/credits'
import { baseProducts, findProduct, matchProductName } from '../data/products'
import { detectProduct } from '../utils/vision'
import { generateScript, reviewScript, apiBase } from '../utils/llm'
import { generateVideoTask, videoCapability, resolveVideoDuration, supportedResolutions, parseAllowedResolutions } from '../utils/videoapi'
import { useAppStore } from '../stores/app'
import { toast } from '../utils/toast'
import { voicesFor, ttsProtocol } from '../data/ttsVoices'

const props = defineProps({
  templates: { type: Array, required: true },
  initialTemplate: String,
  filterKinds: Boolean,
  accent: { type: String, default: 'green' }
})
const store = useAppStore(), router = useRouter()

// —— 用户偏好持久化：文案方式 / 成片方式 / 农产品种类，刷新、重启、切页后都保持 ——
const COPY_PREF_KEY = 'zn_video_copy_mode', VIDEO_PREF_KEY = 'zn_video_render_mode'
const scoped = key => key + ':' + (store.user?.id || 'guest')
const readPref = (key, fallback) => { try { return localStorage.getItem(scoped(key)) || fallback } catch { return fallback } }
const savePref = (key, value) => { try { localStorage.setItem(scoped(key), value) } catch {} }

// —— 模式与模板 ——
const mode = ref('template')
const kindFilter = ref('全部')
const visibleTemplates = computed(() => kindFilter.value === '全部' ? props.templates : props.templates.filter(t => t.kind === kindFilter.value))
const pick = name => {
  const hit = name ? props.templates.find(t => t.name === name) : null
  if (name && !hit) toast(`未找到模板「${name}」，已使用默认模板`, 'info', 3200)
  return hit || props.templates[0]
}
const selected = ref(pick(props.initialTemplate))
const prompt = ref(selected.value.prompt)
const ratio = ref(selected.value.ratio), duration = ref(selected.value.duration), style = ref(selected.value.style)
const layout = ref(selected.value.layout), bgm = ref(selected.value.bgm)
const curScene = ref(0), player = ref(null), showCredits = ref(false)
// 模板数据占位：同一占位只出现一次，填一次全局生效（C-13）
const fillValues = ref({})
const templateFills = computed(() => templatePlaceholders(selected.value))
const setFill = (key, val) => { fillValues.value = { ...fillValues.value, [key]: val } }
// 实际生效的占位值：文旅模板把所选「名称 / 地址」并进去（地址就是 {地点}）
const effFills = computed(() => (mode.value === 'template' && selected.value?.kind === '文旅' && selected.value?.picker
  ? { ...fillValues.value, '景点': spotName.value, '地点': spotAddr.value }
  : fillValues.value))
// 文旅选了目的地后，「地点」不再单独让用户填一遍
const visibleFills = computed(() => templateFills.value.filter(f => !(f.key === '地点' && selected.value?.kind === '文旅' && selected.value?.picker)))
// 交给文案/视频模型的目的地说明
const spotText = computed(() => {
  if (mode.value !== 'template' || isAgri.value) return ''
  const t = [spotName.value, spotAddr.value].map(x => String(x || '').trim()).filter(Boolean)
  return t.length ? `目的地：${t.join('，')}` : ''
})

function choose(t) {
  selected.value = t
  prompt.value = t.prompt
  ratio.value = t.ratio; duration.value = t.duration; style.value = t.style
  layout.value = t.layout; bgm.value = t.bgm
  curScene.value = 0
  fillValues.value = {}
  applyTemplatePick(t)
}
watch(() => props.initialTemplate, n => { if (n) { mode.value = 'template'; choose(pick(n)) } })

// 预览与成片共用 videoView：选了农产品时，样片也直接展示该品类的真实分镜，
// 避免“预览是模板苹果园、成片是香蕉”的割裂
const previewRecord = computed(() => ({
  type: mode.value === 'image' ? '图生视频' : '模板创作',
  template: selected.value.name,
  baseTemplate: selected.value.name,
  kind: selected.value.kind,
  productId: isAgri.value ? productId.value : '',
  productOverride: { spec: specOverride.value, price: priceOverride.value, origin: originOverride.value },
  layout: layout.value, bgm: bgm.value,
  prompt: prompt.value, ratio: ratio.value, duration: duration.value, style: style.value,
  placeholderValues: effFills.value,
  // 图生视频的样片直接使用上传图，成片与预览保持一致
  sourceImages: mode.value === 'image' ? uploads.value.map(u => u.dataUrl) : [],
  thumb: mode.value === 'image' ? (uploads.value[0]?.dataUrl || '') : '',
  storySeed: `${selected.value.name}${prompt.value}`
}))
const previewView = computed(() => videoView(previewRecord.value))
const previewScenes = computed(() => previewView.value.scenes?.length ? previewView.value.scenes : selected.value.scenes)
// 预览、播放器、导出共用同一张镜头时长表，长文案多停一点，总时长与所选一致
const previewMs = computed(() => sceneMsList(duration.value, previewScenes.value))

// —— 样片下方的参数标签：点击弹出选项，与下方表单联动 ——
const LAYOUT_NAMES = { ecom: '带货种草', vlog: '打卡探店', story: '纪实故事' }
const BGMS = [...new Set(allTemplates.map(t => t.bgm))]
const STYLES = ['清新自然', '电影质感', '活力宣传', '纪实风格', '国风人文']
const openChip = ref('')
const chips = computed(() => [
  { key: 'layout', name: '版式', label: LAYOUT_NAMES[layout.value], dark: true, value: layout.value, set: v => { layout.value = v },
    options: Object.entries(LAYOUT_NAMES).map(([v, l]) => ({ v, l })) },
  { key: 'bgm', name: '配乐', label: bgm.value, icon: Music, grid: true, value: bgm.value, set: v => { bgm.value = v },
    options: BGMS.map(v => ({ v, l: v })) },
  { key: 'ratio', name: '画幅', label: ratio.value, value: ratio.value, set: v => { ratio.value = v },
    options: [['9:16', '9:16 竖屏'], ['16:9', '16:9 横屏'], ['1:1', '1:1 方形']].map(([v, l]) => ({ v, l })) },
  { key: 'duration', name: '时长', label: duration.value, value: duration.value, set: v => { duration.value = v },
    options: durationOptions.value.map(v => ({ v, l: v })) },
  { key: 'style', name: '风格调色', label: style.value, value: style.value, set: v => { style.value = v },
    options: STYLES.map(v => ({ v, l: v })) }
])
// 根据标签在屏幕上的位置决定菜单向右还是向左展开，避免超出屏幕
const menuRight = ref(false)
function toggleChip(c, e) {
  if (openChip.value === c.key) { openChip.value = ''; return }
  const r = e.currentTarget.getBoundingClientRect()
  menuRight.value = r.left + (c.grid ? 232 : 150) > window.innerWidth - 8
  openChip.value = c.key
}
function pickChip(c, v) { c.set(v); openChip.value = '' }
const closeChip = () => { openChip.value = '' }
onMounted(() => document.addEventListener('click', closeChip))
onBeforeUnmount(() => document.removeEventListener('click', closeChip))

function toggleTplFav(t) {
  const on = store.toggleFav({ kind: 'template', refId: t.name, title: t.name, sub: `${t.kind}模板 · ${t.desc}` })
  toast(on ? `已收藏模板「${t.name}」` : '已取消收藏')
}

// 文生视频的示例描述
const examples = computed(() => props.templates.slice(0, 3).map(t => t.prompt))

// —— 图片上传（多图：校验 → 解码 → 压缩成可持久化 dataURL）——
// 上限 3 张：每张压缩到 720px JPEG，写入 localStorage 后记录仍能正常显示。
const MAX_UPLOAD = 3, MAX_UPLOAD_MB = 10
const PROMPT_MAX = 500
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif'
const uploads = ref([])                       // [{ key, name, file, dataUrl }]（file 仅内存用于识图）
const preview = computed(() => uploads.value[0]?.dataUrl || '')
const uploadInput = ref(null)
// 识别到的农产品：决定成片的文案、价格、小黄车和实拍素材（只在助农场景启用）
const productId = ref(''), detecting = ref(false)
// 识别结果元信息：置信度与来源（text/color），用于“识别为 xx（置信度 yy%）”
const detectInfo = ref(null)
// 低置信候选：不自动回填，展示“可能是 xx，确认一下” + 一键确认
const detectPending = ref(null)
// 用户是否手动改过品类：手动选择优先，自动识别不得覆盖
const manualPick = ref(false)
let detectSeq = 0
const detectPct = computed(() => Math.round((detectInfo.value?.confidence || 0) * 100))
// 由“当前选中的模板”决定助农/文旅：AI 视频工厂混排两类模板时，不能用页面第一个模板一概而论
const isAgri = computed(() => (selected.value?.kind || props.templates[0]?.kind || '助农') !== '文旅')
// —— 模板联动的选择框：每个模板自带品类/目的地选项（templates.js 里的 picker）——
// 助农：茶园模板选「茶叶品种 + 茶园地址」，丰收模板选「作物品种 + 种植地」……
// 文旅：景区模板选「景区名称 + 景区地址」，古镇模板选「古镇名称 + 古镇地址」……
// 每个模板的选择单独记住，切回来时沿用；没选过就用该模板的第一个选项，保证样片和模板内容一致。
const PICK_KEY = 'zn_video_pick_by_tpl'
const pickKey = () => PICK_KEY + ":" + (store.user?.id || "guest")
const readPicks = () => { try { return JSON.parse(localStorage.getItem(pickKey()) || '{}') || {} } catch { return {} } }
const savePick = (tplId, val) => {
  if (!tplId) return
  try { const m = readPicks(); m[tplId] = val; localStorage.setItem(pickKey(), JSON.stringify(m)) } catch {}
}
const tplPicker = computed(() => selected.value?.picker || null)
// 模板创作下拉框：只列该模板相关的品类/品种；图生视频识图仍用基础品类
const pickerProducts = computed(() => {
  const ids = tplPicker.value?.options
  return isAgri.value && Array.isArray(ids) && ids.length ? ids.map(findProduct).filter(Boolean) : baseProducts
})
// 文旅目的地：名称 + 地址（名称可从预设里选，也可自定义）
const spotName = ref(''), spotAddr = ref(''), spotCustom = ref(false)
const spotOptions = computed(() => (!isAgri.value && tplPicker.value?.options) || [])
const spotSel = computed({
  get: () => (spotCustom.value ? '__custom' : spotName.value),
  set: v => {
    if (v === '__custom') { spotCustom.value = true; spotName.value = ''; spotAddr.value = ''; return }
    spotCustom.value = false
    const hit = spotOptions.value.find(o => o[0] === v)
    spotName.value = v
    if (hit) spotAddr.value = hit[1]
  }
})
function applyTemplatePick(t) {
  const saved = readPicks()[t?.id]
  if (t?.kind === '文旅') {
    productId.value = ''
    const opts = t.picker?.options || []
    const s = saved && typeof saved === 'object' ? saved : null
    spotName.value = s ? String(s.name || '') : (opts[0]?.[0] || '')
    spotAddr.value = s ? String(s.addr || '') : (opts[0]?.[1] || '')
    spotCustom.value = !!(s && s.name !== undefined && !opts.some(o => o[0] === s.name))
    return
  }
  spotName.value = ''; spotAddr.value = ''; spotCustom.value = false
  const ids = t?.picker?.options || []
  productId.value = typeof saved === 'string' && (saved === '' || ids.includes(saved) || (!ids.length && findProduct(saved)))
    ? saved
    : (ids[0] || '')
}
applyTemplatePick(selected.value)
watch(productId, v => { if (mode.value === 'template' && isAgri.value) savePick(selected.value?.id, v || '') })
watch([spotName, spotAddr], ([n, a]) => { if (mode.value === 'template' && !isAgri.value) savePick(selected.value?.id, { name: n, addr: a }) })
// 切到文旅时清掉助农残留的品类，避免文案里混进大米/柑橘
watch(() => selected.value?.kind, k => { if (k === '文旅') productId.value = '' })
const product = computed(() => findProduct(productId.value))
// 模板分镜节拍（画面 + 字幕）：文案模型逐条照写、视频模型逐镜头照拍，内容跟模板主题保持一致
const tplBeats = computed(() => (mode.value === 'template'
  ? templateBeats(selected.value, isAgri.value ? product.value : null, effFills.value)
  : null))
// 只有带货模板（ecom）才允许卖货话术；科普、纪实、文旅模板一律不写价格/小黄车
const tplCommerce = computed(() => mode.value === 'template' ? (isAgri.value && selected.value?.layout === 'ecom') : isAgri.value)
// 产地 / 规格 / 价格：按识别品类自动填默认值，用户可以改，改完会同步到成片
const specOverride = ref(''), priceOverride = ref(''), originOverride = ref('')
watch(product, p => {
  specOverride.value = p ? p.spec : ''
  priceOverride.value = p ? p.price : ''
  originOverride.value = p ? p.origin : ''
}, { immediate: true })
/** 一键确认低置信候选：确认后按“用户手动选择”处理，后续识别不再覆盖 */
function confirmPending() {
  if (!detectPending.value) return
  productId.value = detectPending.value.id
  manualPick.value = true
  detectInfo.value = { confidence: detectPending.value.confidence, by: 'color' }
  toast(`已确认为 ${detectPending.value.emoji} ${detectPending.value.name}`, 'success', 3200)
  detectPending.value = null
}
/** 下拉框手动改选：记录手动选择，清掉低置信候选 */
function onProductPick() {
  manualPick.value = true
  detectPending.value = null
  detectInfo.value = null
}

/** 校验 + 解码 + 压缩：非图片/超大/无法解码的图在这里被拦下，不会进入成片 */
function compressImage(f, maxSide = 720, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(f)
    const img = new Image()
    const fail = () => { URL.revokeObjectURL(url); reject(new Error('图片解码失败')) }
    img.onload = () => {
      try {
        if (!img.width || !img.height) return fail()
        const s = Math.min(1, maxSide / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(img.width * s))
        c.height = Math.max(1, Math.round(img.height * s))
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        const dataUrl = c.toDataURL('image/jpeg', quality)
        URL.revokeObjectURL(url)
        dataUrl ? resolve(dataUrl) : reject(new Error('图片解码失败'))
      } catch { fail() }
    }
    img.onerror = fail
    img.src = url
  })
}

async function upload(e) {
  const input = e.target
  const picked = Array.from(input.files || [])
  input.value = ''                              // 允许连续选择同一个文件
  if (!picked.length) return
  const room = MAX_UPLOAD - uploads.value.length
  if (room <= 0) { toast(`最多上传 ${MAX_UPLOAD} 张图片，请先删除已有图片`, 'info', 3200); return }
  const accepted = [], rejected = []
  for (const f of picked.slice(0, room)) {
    const ext = (String(f.name || '').match(/\.[^.]+$/) || [''])[0].toLowerCase()
    // MIME / 扩展名双重拦截：二者都指向非图片时直接拒绝
    if ((f.type && !f.type.startsWith('image/')) || (ext && !IMAGE_EXT.test(ext))) {
      rejected.push(`${f.name || '未命名文件'}（不是图片）`); continue
    }
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
      rejected.push(`${f.name}（超过 ${MAX_UPLOAD_MB}MB）`); continue
    }
    try {
      const dataUrl = await compressImage(f)
      accepted.push({ key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: f.name, file: f, dataUrl })
    } catch { rejected.push(`${f.name}（图片无法解析）`) }
  }
  if (picked.length > room) rejected.push(`超出上限的 ${picked.length - room} 张（最多 ${MAX_UPLOAD} 张）`)
  if (rejected.length) toast(`已跳过：${rejected.join('；')}`, 'info', 5200)
  if (!accepted.length) return
  const isFirst = !uploads.value.length
  uploads.value = [...uploads.value, ...accepted]
  if (!isFirst || !isAgri.value) return
  // 识图只用第一张，后添加的图片不影响已识别品类
  const seq = ++detectSeq
  // 用户手动选过的品类优先：识别结果只提示，不回填、不覆盖
  const keepManual = manualPick.value && !!productId.value
  if (!keepManual) { productId.value = ''; detectInfo.value = null }
  detectPending.value = null
  detecting.value = true
  const res = await detectProduct(uploads.value[0].file, prompt.value)
  if (seq !== detectSeq) return
  detecting.value = false
  const found = res.id ? findProduct(res.id) : null
  if (found) {
    const pct = Math.round((res.confidence || 0) * 100)
    if (keepManual) {
      toast(`识别到 ${found.name}，已保留你手动选择的 ${product.value?.name || '品类'}`, 'info', 3600)
      return
    }
    // 可用候选直接回填，用户仍可用下拉框一键改选
    productId.value = found.id
    detectInfo.value = { confidence: res.confidence, by: res.by }
    toast(`识别为 ${found.emoji} ${found.name}（置信度 ${pct}%），可在下方一键改选`, 'info', 3600)
    return
  }
  const guess = res.guess ? findProduct(res.guess) : null
  if (guess) {
    // 置信度低：给出候选与置信度，等用户一键确认，而不是空下拉
    detectPending.value = { id: guess.id, name: guess.name, emoji: guess.emoji, confidence: res.confidence }
    toast(`可能是 ${guess.name}（置信度 ${Math.round((res.confidence || 0) * 100)}%），确认一下`, 'info', 4200)
    return
  }
  // 三种失败原因分别提示，避免笼统的“未识别”
  const reason = {
    'no-signal': '没有从图片里拿到可用信息（图片过暗、过灰或无法解码），请手动选择品类',
    unmapped: '识别到画面主色调，但映射不到本地品类，请手动选择品类',
    'not-product': '这张图不属于已支持的农产品品类，请换一张产品或手动选择品类'
  }[res.code] || '未识别到品类，请手动选择品类'
  toast(reason, 'info', 4600)
}
function pickMore() { uploadInput.value?.click() }
function removeUpload(i) {
  detectSeq++
  uploads.value = uploads.value.filter((_, k) => k !== i)
  if (!uploads.value.length) {
    productId.value = ''; detecting.value = false
    detectInfo.value = null; detectPending.value = null; manualPick.value = false
  }
}
function clearFile() {
  detectSeq++
  uploads.value = []
  productId.value = ''
  detecting.value = false
  detectInfo.value = null
  detectPending.value = null
  manualPick.value = false
}
// 切换创作模式时清掉上传图和品类，避免把上一次的农产品/图片带进新任务
function setMode(m) {
  if (m === mode.value) return
  mode.value = m
  clearFile()
  curScene.value = 0
  // 回到模板创作：恢复该模板的品类 / 目的地选择
  if (m === 'template') applyTemplatePick(selected.value)
}

// —— 生成 ——
const steps = ['解析创意描述', '生成分镜画面', '合成字幕与配乐', '渲染输出成片']
const generating = ref(false), progress = ref(0), apiCalling = ref(false)
const api = computed(() => store.activeApi)
// 视频成片用独立的视频模型配置；未单独配置时才回退到文本 API（兼容旧用法）
const videoApi = computed(() => store.activeVideoApi || store.activeApi)
const cap = computed(() => videoCapability(videoApi.value))

// —— 分辨率：跟着当前视频模型走，只显示该模型真实支持的档位 ——
const resolution = ref('')
const videoResolutions = computed(() => supportedResolutions(videoApi.value))
// 模型或支持档位变化时，自动校正选择（原值不支持就落到默认档）
watch(videoResolutions, list => {
  if (!list.length) { resolution.value = ''; return }
  if (!list.includes(resolution.value)) resolution.value = list[0]
}, { immediate: true })
// 文案方式 / 成片方式：界面上的 copyMode、videoMode 是“最终生效值”，
// 用户偏好单独持久化。这样既不会出现“界面显示本地、内部仍是 API”，
// 也不会因为一次不可用把用户选择永久锁死——条件恢复后自动回到 API。
const copyPref = ref(readPref(COPY_PREF_KEY, 'api'))
const videoPref = ref(readPref(VIDEO_PREF_KEY, 'local'))
// —— 配音：视频模型始终无声生成；需要声音时由我们按字幕逐句语音合成，再在桌面端用 ffmpeg 合成成片 ——
// 这样声音和字幕都来自同一份文案，画面里不会出现模型自己编的第二套字幕。
const VOICE_KEY = 'zn_video_voice'
// 三种：off 无声 ｜ tts 按字幕配音（我们合成）｜ model 使用视频模型自带音频（模型自己口播并带字幕）
const voicePref = ref(({ on: 'tts' })[readPref(VOICE_KEY, 'off')] || readPref(VOICE_KEY, 'off'))
// 语音模型在「模型服务中心 → 语音合成模型」里配置与启用，这里只选本次的音色（默认用配置里的音色）
const ttsApi = computed(() => store.activeTtsApi)
const voiceList = computed(() => {
  const list = ttsApi.value ? voicesFor(ttsApi.value) : []
  const cur = ttsApi.value?.voice
  return cur && !list.some(v => v[0] === cur) ? [[cur, cur], ...list] : list
})
const ttsVoice = ref('')
watch(ttsApi, c => { ttsVoice.value = c?.voice || '' }, { immediate: true })
const hasDesktop = typeof window !== 'undefined' && !!window.desktop?.composeVoice
const canCompose = computed(() => hasDesktop && !!ttsApi.value)
const voiceBlock = computed(() => !hasDesktop
  ? '配音合成需要桌面版（要用 ffmpeg 把声音合进视频）'
  : !ttsApi.value ? '还没有启用语音合成模型：请到「模型服务中心 → 语音合成模型」添加并启用' : '')
const voiceOn = computed(() => voicePref.value === 'tts' && canCompose.value)
// 使用视频模型音频：模型自己生成口播和同期字幕；这时文案模型不调用、我们也不叠加字幕，保证只有一套字幕
const modelAudio = computed(() => voicePref.value === 'model')
function setVoice(m) {
  if (m === 'tts' && voiceBlock.value) {
    toast(voiceBlock.value, 'info', 5200)
    if (hasDesktop && !ttsApi.value) router.push('/models')
    return
  }
  voicePref.value = m
  savePref(VOICE_KEY, m)
}

// API 配置缺项要指到具体字段，而不是笼统“未接入/不可用”
const apiIssue = computed(() => {
  const a = api.value
  if (!a) return ''
  if (!String(a.baseUrl || '').trim()) return 'API 配置缺少 Base URL，请到「模型服务中心」补全'
  if (!String(a.apiKey || '').trim()) return 'API 配置缺少 API Key，请到「模型服务中心」填写'
  if (!String(a.model || '').trim()) return 'API 配置缺少模型名，请到「模型服务中心」填写'
  const st = String(a.status || '')
  if (/失败|error|fail/i.test(st)) return `API 连通性测试失败：${st.replace(/^失败[：:]\s*/, '')}，请到「模型服务中心」重新测试`
  return ''
})
// 文案模型只在「没接入 API / API 配置不完整」时才禁用；
// 模板创作没选品类不再阻断调用——只给一条提示，避免用户以为模型坏了。
const copyBlock = computed(() => {
  if (!api.value) return '未接入 API 模型：请先到「模型服务中心」接入后再使用模型文案'
  if (apiIssue.value) return `${apiIssue.value}（当前无法调用模型）`
  return ''
})
const copyUsable = computed(() => !copyBlock.value)
const copyMode = computed(() => (copyPref.value === 'api' && copyUsable.value ? 'api' : 'local'))
const copyByModel = computed(() => copyMode.value === 'api')
// 农产品字段高亮：不可用时点击“API 模型生成”直接把用户带到该字段
const productField = ref(null), productFlash = ref(false)
let flashTimer = null
onBeforeUnmount(() => clearTimeout(flashTimer))
function highlightProduct() {
  productFlash.value = true
  productField.value?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => { productFlash.value = false }, 1800)
}
function setCopyMode(m) {
  if (m === 'api' && copyBlock.value) {
    toast(copyBlock.value, 'info', 5200)
    if (mode.value === 'template' && isAgri.value && !productId.value) highlightProduct()
    return
  }
  copyPref.value = m
  savePref(COPY_PREF_KEY, m)
}

// 成片方式与文案方式相互独立：只有视频接口能力不足时才不可用
const videoBlock = computed(() => {
  if (!videoApi.value) return '未接入视频模型：成片只能使用本地合成'
  const v = videoApi.value
  if (!String(v.baseUrl || '').trim()) return '视频模型配置缺少 Base URL，请到「模型服务中心」补全（视频生成模型）'
  if (!String(v.apiKey || '').trim()) return '视频模型配置缺少 API Key，请到「模型服务中心」填写（视频生成模型）'
  if (!String(v.model || '').trim()) return '视频模型配置缺少模型名，请到「模型服务中心」填写（视频生成模型）'
  if (!cap.value.supported) return `${cap.value.label}：成片只能本地合成；需要真实视频请在「模型服务中心」单独接入 MiniMax 海螺 / 火山方舟 Seedance`
  if (mode.value === 'image' && !cap.value.supportsImage) return '当前视频模型不支持图片输入：图生视频请改用 I2V 模型或本地合成'
  return ''
})
const videoMode = computed(() => (videoPref.value === 'api' && !videoBlock.value ? 'api' : 'local'))
const durationOptions = computed(() => {
  if (videoMode.value !== 'api') return ['5 秒', '10 秒', '15 秒', '30 秒']
  const cfg = videoApi.value
  return [4, 5, 6, 8, 10, 15].filter(n => resolveVideoDuration(cfg, n) === n).map(n => n + ' 秒')
})
watch([durationOptions, duration], ([list, value]) => {
  if (!list.includes(value)) duration.value = list.includes('10 秒') ? '10 秒' : list[0]
}, { immediate: true })
function setVideoMode(m) {
  if (m === 'api' && videoBlock.value) { toast(videoBlock.value, 'info', 5600); return }
  videoPref.value = m
  savePref(VIDEO_PREF_KEY, m)
}
// 不可用时明确告诉用户“选择已保留、缺什么条件”，避免被误认为切不回 API
const copyHint = computed(() => {
  if (copyBlock.value) return copyPref.value === 'api' ? `${copyBlock.value}（已保留「API 模型生成」，条件满足后自动启用）` : copyBlock.value
  if (modelAudio.value && videoMode.value === 'api') return copyByModel.value
    ? `已选「使用视频模型音频」：${api.value.model} 只按模板写口播文案并交给视频模型，字幕由视频模型直接生成，不再另外叠加`
    : '已选「使用视频模型音频」：口播用模板文案交给视频模型，字幕由视频模型直接生成'
  return copyByModel.value ? `将调用 ${api.value.model} 写文案，并按镜头槽位校验` : '不调用模型，文案由本地模板生成'
})
const videoHint = computed(() => {
  if (videoBlock.value) return videoPref.value === 'api' ? `${videoBlock.value}（已保留「API 真实生成」，条件满足后自动启用）` : videoBlock.value
  return copyMode.value === 'local' ? '文案方式与成片方式相互独立：文案用本地模板时，成片仍可调用视频模型真实生成' : `${cap.value.label}：真实生成较慢，请耐心等待`
})
const videoTask = ref({ open: false, elapsed: 0, message: '', error: '' })
let taskAbort = null
const stepText = computed(() => apiCalling.value ? '调用大模型生成文案…' : steps[Math.min(Math.floor(progress.value / 25), 3)])
let timer = null
onBeforeUnmount(() => { clearInterval(timer); taskAbort?.abort?.() })

function cancelVideoTask() { taskAbort?.abort?.() }

// 视频提示词统一构造
// 视频提示词统一构造
// 流程：先由文案模型定稿字幕（script）→ 再把字幕「翻译成画面动作」写进视频提示词。
//
// 【关键】绝不能把字幕原文交给视频模型：
//   一旦提示词里出现「字幕：xxx」或成句中文，模型会试图把文字画进画面，
//   而 AI 生成的中文必然是模糊/乱码（这正是"字幕清晰度很低"的原因）。
//   正确做法：字幕只作为叠加层显示；给视频模型的只有「纯画面描述」。
// 两种视频提示词共用的画面信息：主体品类、地点、用户描述、模板镜头
function promptContext(prod) {
  const flat = x => String(x || '').replace(/\s*·\s*/g, '').trim()
  return {
    subject: prod && isAgri.value ? prod.name : '',
    place: isAgri.value ? flat(originOverride.value || prod?.origin) : [spotName.value, spotAddr.value].map(flat).filter(Boolean).join('，'),
    // 用户描述里去掉【】高亮标记和引号，避免被当成要写上去的字
    desc: String(prompt.value || '').replace(/[【】「」“”"]/g, '').trim(),
    // 模板创作：直接用模板每个镜头的画面描述（科普模板就拍育苗、查虫、水肥一体……）
    beatShots: (tplBeats.value || []).map((b, i) => (b.visual ? `${i + 1}. ${b.visual}` : '')).filter(Boolean)
  }
}

function buildVideoPrompt({ tpl, prod, script }) {
  // 排查结论：模型烧字的主要诱因是提示词里出现了「要显示的文字」——
  //   · 「主题：沙瓤爆汁」这类花字标题、「镜头1：挂满枝头 个个又大又红」这类字幕原文；
  //   · 「抖音带货短视频」这类风格词（这类视频天生带大字幕/花字，模型会照着画字）；
  //   · 规格、价格等数字（会被画成价签）。
  // 所以这里只给纯画面描述：主体、场景、动作、镜头，任何要上屏的文字都不进提示词。
  const isTour = tpl.kind === '文旅'
  const { subject, place, desc, beatShots } = promptContext(prod)
  const captionCount = (script?.captions || []).filter(c => String(c || '').trim()).length
  const shotCount = Math.min(Math.max(captionCount, 4), 5)

  const shots = beatShots.length
    ? beatShots
    : isTour
    ? [
        '1. 目的地全景，镜头缓慢推进',
        '2. 特色场景近景特写',
        '3. 游客在场景中自然游玩互动',
        '4. 人文细节特写',
        '5. 收尾远景回望'
      ]
    : subject
      ? [
          `1. 人物手持${subject}靠近镜头，展示外形和色泽，表情自然热情`,
          `2. ${subject}在产地环境中的近景特写，镜头从上往下俯拍`,
          `3. 手持${subject}对着镜头缓慢转动，展示完整外观`,
          '4. 人物面向镜头微笑点头，做出推荐的手势',
          `5. ${subject}产地全景，镜头缓慢拉远`
        ]
      : [
          '1. 产地全景，镜头缓慢推进',
          '2. 主体近景特写',
          '3. 人物劳作或展示的中景',
          '4. 人物面向镜头微笑',
          '5. 收尾远景'
        ]

  return [
    // 不出字的硬约束放最前面，中英各写一遍（部分模型对英文约束更敏感）
    '【硬性要求】纯画面视频，全程不出现任何文字：没有字幕、标题、花字、价签、水印、logo、数字，包装上的字也要模糊。',
    'No text of any kind on screen: no subtitles, no captions, no titles, no letters, no numbers, no price tags, no watermark, no logo.',
    subject ? `【主体】全片只出现${subject}，不出现其它农产品或果树。` : '',
    place ? `【地点】${place}` : '',
    desc ? `【画面内容】${desc}` : '',
    `【镜头设计】共 ${beatShots.length || shotCount} 个镜头，按顺序：`,
    ...(beatShots.length ? shots : shots.slice(0, shotCount)),
    // 有声视频时模型会自己编口播台词并配字幕，这里明确不要人声
    '【声音】只要环境声和轻音乐，人物不说话，没有口播、旁白和对白。',
    `【风格】${style.value}，真人实拍质感，画面清晰锐利，光线通透，色彩自然，镜头稳定，避免 AI 塑料感。`,
    '【再次强调】画面中不要出现任何文字或字幕。'
  ].filter(Boolean).join('\n')
}

// 「使用视频模型音频」时的提示词：允许模型口播，并要求画面底部配同步的清晰字幕；
// 口播内容用模板节拍（本地文案），不调用文案模型
function buildAudioVideoPrompt({ prod, narration }) {
  const { subject, place, desc, beatShots } = promptContext(prod)
  const lines = (narration || []).map(x => plain(String(x)).trim()).filter(Boolean)
  return [
    subject ? `【主体】全片只出现${subject}，不出现其它农产品或果树。` : '',
    place ? `【地点】${place}` : '',
    desc ? `【画面内容】${desc}` : '',
    beatShots.length ? `【镜头设计】共 ${beatShots.length} 个镜头，按顺序：` : '',
    ...beatShots,
    lines.length ? `【口播】用自然、清晰的普通话旁白依次说出：${lines.map(x => `“${x}”`).join('，')}。` : '【口播】配一段与画面内容相符的普通话旁白。',
    '【字幕】在画面底部居中配上与口播完全一致的简体中文字幕，白色粗体、黑色描边，字迹清晰，逐句出现；不要出现价签、水印、logo。',
    `【风格】${style.value}，真人实拍质感，画面清晰锐利，光线通透，色彩自然，镜头稳定，避免 AI 塑料感。`
  ].filter(Boolean).join('\n')
}

// 调用用户接入的视频接口生成真实视频（异步任务，通常 1–5 分钟）
async function generateWithApi() {
  const revision = store.revision
  const cfg = videoApi.value
  if (!cfg) { toast('请先在「模型服务中心」接入视频生成模型', 'info'); return }
  if (mode.value === 'image' && !uploads.value.length) { toast('请先上传一张图片', 'info'); return }
  if (mode.value === 'image' && isAgri.value && !productId.value) { toast('请先确认图片中的农产品品类，避免素材与图片不符', 'info'); return }
  if (mode.value === 'image' && !cap.value.supportsImage) {
    toast('当前视频接口不支持图片输入，请切换支持图生视频的接口，或改用本地合成', 'info', 4500)
    return
  }
  if (mode.value === 'text' && !prompt.value.trim()) { toast('请先填写视频创意描述', 'info'); return }

  const started = Date.now()
  const tick = setInterval(() => { videoTask.value.elapsed = Math.floor((Date.now() - started) / 1000) }, 1000)
  const ctrl = new AbortController()
  taskAbort = ctrl
  videoTask.value = { open: true, elapsed: 0, message: '正在提交视频任务…', error: '' }

  try {
    const tpl = selected.value
    const thumb = mode.value === 'image' ? (uploads.value[0]?.dataUrl || '') : ''
    const prod = product.value

    // ① 先由文案模型生成字幕/分镜文案（拿到 captions 与 headline）。
    //    字幕先定稿，再把字幕内容编进视频提示词，让画面与字幕对齐。
    let script = null
    const useModelAudio = modelAudio.value
    // 使用视频模型音频：文案模型只按模板写「口播文案」，写进视频提示词交给视频模型念出并自带字幕；
    // 这份文案不作为我们的字幕叠加到视频上
    let narrationLines = null
    if (useModelAudio && copyByModel.value) {
      videoTask.value.message = `正在让 ${api.value?.model || '文案模型'} 按模板写口播文案…`
      apiCalling.value = true
      try {
        const s = await generateScript(api.value, {
          mode: mode.value,
          prompt: spotText.value ? `${prompt.value}（${spotText.value}）` : prompt.value,
          image: thumb,
          product: isAgri.value ? prod?.name : undefined,
          kind: tpl.kind,
          theme: mode.value === 'template' ? tpl.name : '',
          durationSec: parseInt(duration.value, 10) || 0,
          beats: tplBeats.value,
          commerce: tplCommerce.value,
          narration: true
        })
        narrationLines = (s?.captions || []).map(c => plain(String(c || '')).replace(/[“”"「」]/g, '').trim()).filter(Boolean)
        console.info('[文案] 口播文案（交给视频模型，不叠加为字幕）', narrationLines)
      } catch (e) {
        console.error('[文案] 口播文案生成失败', e)
        toast(`文案模型调用失败：${e.message}（本次口播改用模板文案）`, 'info', 5000)
      } finally {
        apiCalling.value = false
      }
    } else if (useModelAudio) {
      console.info('[文案] 使用视频模型音频 + 本地文案：口播直接用模板文案')
    } else if (copyByModel.value) {
      videoTask.value.message = `正在让 ${api.value?.model || '文案模型'} 写字幕…`
      apiCalling.value = true
      const t0 = Date.now()
      try {
        script = await generateScript(api.value, {
          mode: mode.value,
          prompt: spotText.value ? `${prompt.value}（${spotText.value}）` : prompt.value,
          image: thumb,
          product: isAgri.value ? prod?.name : undefined,
          kind: tpl.kind,
          theme: mode.value === 'template' ? tpl.name : '',
          durationSec: parseInt(duration.value, 10) || 0,
          beats: tplBeats.value,
          commerce: tplCommerce.value
        })
        const ms = Date.now() - t0
        console.info(`[文案] 生成成功，耗时 ${ms}ms，字幕 ${script?.captions?.length || 0} 条`, script)
        if (ms < 300) {
          // 太快说明可能没真的走网络，给出可诊断的提示
          console.warn('[文案] 耗时异常短，请确认文案模型是否真的被调用', api.value)
        }
      } catch (e) {
        console.error('[文案] 生成失败', e)
        toast(`文案模型调用失败：${e.message}（本次改用模板文案）`, 'info', 5000)
      } finally {
        apiCalling.value = false
      }
    } else {
      console.info('[文案] 当前为「本地文案」模式，不调用文案模型，script 将为空')
    }

    // ② 文案兜底：模型没给出字幕时用模板镜头文案（保证视频提示词有内容可依）
    // 使用视频模型音频时不存字幕（模型自己带字幕），只把模板节拍作为口播内容交给视频模型
    const narration = useModelAudio ? (narrationLines?.length ? narrationLines : (tplBeats.value || []).map(b => b.caption).filter(Boolean)) : []
    if (!useModelAudio && (!script || !(script.captions?.length || script.headline))) {
      // 模板创作：用模板节拍字幕（逐镜头对应）；文生/图生：用用户描述的分句，不再借用无关模板的字幕
      const isTplMode = mode.value === 'template'
      const tplCaps = isTplMode
        ? (tplBeats.value || []).map(b => b.caption).filter(Boolean)
        : String(prompt.value || '').split(/[，。；！？,.;!?\n]+/).map(x => x.trim()).filter(x => x.length >= 2).slice(0, 5).map(x => x.slice(0, 12))
      if (tplCaps.length) {
        script = {
          ...(script || {}),
          headline: script?.headline || (isTplMode ? plain(tpl.headline || tpl.name).replace(/\n/g, ' ') : tplCaps[0]),
          captions: script?.captions?.length ? script.captions : tplCaps,
          tags: script?.tags?.length ? script.tags : (isTplMode ? (tpl.tags || []) : []),
          beats: isTplMode || undefined
        }
      }
    }

    ctrl.signal.throwIfAborted()
    if (revision !== store.revision || !store.preferences.allowModels) {
      videoTask.value.open = false
      return
    }
    // ③ 用「已定稿的字幕」来构造视频提示词，让画面贴合字幕节奏
    videoTask.value.message = '正在提交视频任务…'
    const result = await generateVideoTask(cfg, {
      prompt: useModelAudio ? buildAudioVideoPrompt({ prod, narration }) : buildVideoPrompt({ tpl, prod, script }),
      // 只有「使用视频模型音频」时才让模型生成声音；其余情况一律无声，避免模型自编口播字幕
      audio: useModelAudio,
      image: thumb,
      kind: tpl.kind,
      ratio: ratio.value,
      duration: duration.value,
      resolution: resolution.value
    }, {
      signal: ctrl.signal,
      onStatus: s => { videoTask.value.message = s.message || '正在生成中…' }
    })
    ctrl.signal.throwIfAborted()
    if (revision !== store.revision) return
    const url = result.url

    // ④ 生成完成后的回归检查：校验字幕与实际产品/主题是否一致，不一致则自动修正
    if (!useModelAudio && script?.captions?.length && copyByModel.value) {
      videoTask.value.message = '正在校验字幕与视频内容是否一致…'
      try {
        const review = await reviewScript(api.value, {
          product: isAgri.value ? prod?.name : undefined,
          kind: tpl.kind,
          headline: script.headline,
          captions: script.captions,
          prompt: prompt.value,
          beats: tplBeats.value,
          commerce: tplCommerce.value
        })
        if (review.captions?.length) {
          if (review.changed) {
            script = { ...script, captions: review.captions }
            console.info('[回归检查] 字幕已修正', review.issues, '→', review.captions)
            toast('已自动校正字幕，使其与视频内容一致', 'info', 3600)
          } else {
            console.info('[回归检查] 字幕与视频内容一致，无需修改')
          }
        }
      } catch (e) {
        console.warn('[回归检查] 跳过：', e?.message)
      }
    }

    // ⑤ 配音：按最终字幕逐句合成语音，桌面端用 ffmpeg 合成带声音的成片；失败时保留无声成片
    let finalUrl = url, voiceTimeline, voiceInfo
    if (!useModelAudio && voiceOn.value) {
      const caps = (script?.captions?.length ? script.captions : (tplBeats.value || []).map(b => b.caption))
        .map(c => plain(String(c || '')).trim()).filter(Boolean)
      if (caps.length) {
        videoTask.value.message = '正在合成配音…'
        try {
          const r = await window.desktop.composeVoice({
            videoUrl: url,
            captions: caps,
            tts: { base: apiBase(ttsApi.value), apiKey: ttsApi.value.apiKey, model: ttsApi.value.model, voice: ttsVoice.value || ttsApi.value.voice, protocol: ttsProtocol(ttsApi.value) }
          })
          finalUrl = r.url
          voiceTimeline = r.timeline
          voiceInfo = { provider: ttsApi.value.provider, model: ttsApi.value.model, voice: ttsVoice.value || ttsApi.value.voice, tempo: r.tempo }
          console.info('[配音] 合成完成', r)
        } catch (e) {
          console.warn('[配音] 合成失败', e)
          toast(`配音合成失败：${String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}（已保留无声成片）`, 'info', 6000)
        }
      }
    }

    ctrl.signal.throwIfAborted()
    if (revision !== store.revision) return
    const rec = store.addVideo({
      title: mode.value === 'template' ? (spotText.value && spotName.value ? `${spotName.value} · ${tpl.name}` : tpl.name)
        : prod ? `${prod.name} · ${titleFromPrompt(prompt.value, '') || specOverride.value || prod.spec}`
          : titleFromPrompt(prompt.value, 'AI 视频'),
      type: mode.value === 'template' ? '模板创作' : mode.value === 'text' ? '文生视频' : '图生视频',
      template: mode.value === 'template' ? tpl.name : undefined,
      baseTemplate: tpl.name, kind: tpl.kind,
      videoUrl: finalUrl, videoModel: cfg.model,
      // 配音版：原始无声视频地址 + 每句配音的时间轴（字幕按它逐句显示，和声音对齐）
      remoteVideoUrl: finalUrl !== url ? url : undefined,
      voiceTimeline, voice: useModelAudio ? { source: 'video-model' } : voiceInfo,
      // 视频模型自带口播与字幕：播放时不再叠加我们的字幕
      modelAudio: useModelAudio || undefined,
      // 交给视频模型的口播文案（只做记录，不叠加成字幕）
      narration: useModelAudio && narration.length ? narration : undefined,
      // 先写字幕再生成视频：这里保存的 script 就是字幕来源，预览叠层据此显示
      script: script || undefined,
      copySource: useModelAudio ? 'video-model' : script ? 'model' : 'template',
      thumb: mode.value === 'image' ? thumb : undefined,
      sourceImages: mode.value === 'image' ? uploads.value.map(u => u.dataUrl) : undefined,
      productId: isAgri.value && prod ? prod.id : undefined,
      productOverride: isAgri.value && prod ? { spec: specOverride.value.trim(), price: priceOverride.value.trim(), origin: originOverride.value.trim() } : undefined,
      prompt: prompt.value, ratio: ratio.value,
      // 用接口真实生效的时长记录，避免“选 15 秒却显示 10 秒”
      duration: `${result.seconds} 秒`,
      resolution: result.resolution || resolution.value,
      style: style.value,
      storySeed: `${Date.now()}`,
      status: '已完成'
    })
    videoTask.value.open = false
    toast(rec?.thumbDropped ? '真实视频已生成；本地存储空间不足，封面图未保存' : '真实视频生成完成')
    playing.value = rec
  } catch (e) {
    if (e?.name === 'AbortError' || ctrl.signal.aborted) {
      videoTask.value.open = false
      toast('已取消生成', 'info')
      return
    }
    // 若网关在报错里列出了它认可的分辨率档位，自动同步到选择框并提示
    const allowed = parseAllowedResolutions(e?.message)
    if (allowed.length) {
      const cfgNow = videoApi.value
      if (cfgNow) {
        const idx = store.videoApiConfigs.findIndex(x => String(x.id) === String(cfgNow.id))
        if (idx >= 0) {
          store.videoApiConfigs[idx] = { ...store.videoApiConfigs[idx], resolutions: allowed }
          store.saveVideoApis()
        }
      }
      if (!allowed.includes(resolution.value)) resolution.value = allowed[0]
      videoTask.value.error = `${e.message}\n\n已按网关实际支持同步分辨率选项：${allowed.join(' / ')}，请重试。`
      return
    }
    videoTask.value.error = e.message
  } finally {
    clearInterval(tick)
    taskAbort = null
  }
}

async function generate() {
  if (generating.value || videoTask.value.open) return
  try {
    await runGeneration()
  } catch (error) {
    toast(error?.name === 'QuotaExceededError'
      ? '本地空间不足，作品未保存。请备份旧作品后释放空间再试。'
      : '生成或保存失败：' + error.message, 'error', 5500)
  } finally {
    generating.value = false
  }
}
async function runGeneration() {
  const revision = store.revision
  if (videoMode.value === 'api' && cap.value.supported) { await generateWithApi(); return }
  if (mode.value === 'image' && !uploads.value.length) { toast('请先上传一张图片', 'info'); return }
  if (mode.value === 'image' && isAgri.value && !productId.value) { toast('请先确认图片中的农产品品类，避免素材与图片不符', 'info'); return }
  if (mode.value === 'text' && !prompt.value.trim()) { toast('请先填写视频创意描述', 'info'); return }

  const cfg = store.activeApi
  if (!cfg) toast('未接入自定义 API：本次为本地演示成片，体验不完整', 'info', 3800)

  generating.value = true; progress.value = 0
  // 上传时已经压缩并校验过，这里直接复用可持久化的 dataURL
  const thumbPromise = Promise.resolve(mode.value === 'image' ? (uploads.value[0]?.dataUrl || '') : '')

  // copyMode 已是“最终生效值”：API 不可用时自动为 local，这里直接用
  const scriptTask = (async () => {
    if (!cfg || !copyByModel.value) return null
    try {
      const image = mode.value === 'image' ? await thumbPromise : ''
      apiCalling.value = true
      toast(`正在调用 ${cfg.model} 生成文案…`, 'info', 2600)
      return await generateScript(cfg, {
        mode: mode.value,
        prompt: spotText.value ? `${prompt.value}（${spotText.value}）` : prompt.value,
        image,
        // 文旅不传农产品，避免把残留的“大米/柑橘”带进文旅文案
        product: isAgri.value ? product.value?.name : undefined,
        kind: selected.value?.kind || '助农',
        theme: mode.value === 'template' ? selected.value?.name : '',
        beats: tplBeats.value,
        commerce: tplCommerce.value
      })
    } catch (e) {
      toast(`AI 调用失败：${e.message}（已回退到本地文案）`, 'info', 4500)
      return null
    } finally {
      apiCalling.value = false
    }
  })()

  await new Promise(r => { timer = setInterval(() => { progress.value = Math.min(86, progress.value + 4); if (progress.value >= 86) { clearInterval(timer); r() } }, 90) })
  const script = await scriptTask
  progress.value = 94
  await new Promise(r => setTimeout(r, 220))
  progress.value = 100

  const tpl = selected.value
  let prod = product.value
  // 本地识别/用户选择优先；模型品类只在本地为空时参考，且不再落到“时令鲜货”
  if (!prod && script?.product) prod = matchProductName(script.product)
  if (isAgri.value && mode.value !== 'image' && prod) productId.value = prod.id
  const withProduct = isAgri.value && !!prod
  const thumb = await thumbPromise
  // 同品类/同模板最近用过的画面：新任务优先换图，避免连续生成撞图
  // 真实 API 成片没有用本地素材，不能占用轮换名额
  const history = store.videos
    .filter(x => !x.videoUrl && (withProduct ? x.productId === prod.id : (mode.value === 'template' && x.template === tpl.name)))
    .slice(0, 8)
  const usedImgs = [...new Set(history.flatMap(x => videoView(x).scenes.filter(s => !s.still).map(s => s.img)).filter(Boolean))].slice(0, 36)
  // 标题带上用户描述中的画面信息，避免同品类作品全部叫「香蕉 · 5斤装」
  const desc = titleFromPrompt(prompt.value, '')
  if (revision !== store.revision) return
  const rec = store.addVideo({
    title: mode.value === 'template'
      ? (withProduct ? `${prod.name} · ${tpl.name}` : spotText.value && spotName.value ? `${spotName.value} · ${tpl.name}` : tpl.name)
      : withProduct ? `${prod.name} · ${desc || specOverride.value || prod.spec}`
        : desc || 'AI 创意视频',
    type: mode.value === 'template' ? '模板创作' : mode.value === 'text' ? '文生视频' : '图生视频',
    template: mode.value === 'template' ? tpl.name : undefined,
    baseTemplate: tpl.name, kind: tpl.kind,
    layout: mode.value === 'template' ? layout.value : undefined, bgm: bgm.value,
    thumb: mode.value === 'image' ? thumb : undefined,
    // 图片引用持久化：刷新/重启后仍按上传图还原分镜（压缩后的 dataURL，最多 3 张）
    sourceImages: mode.value === 'image' ? uploads.value.map(u => u.dataUrl) : undefined,
    productId: withProduct ? prod.id : undefined,
    productOverride: withProduct ? { spec: specOverride.value.trim(), price: priceOverride.value.trim(), origin: originOverride.value.trim() } : undefined,
    script: script || undefined,
    // 只有实际采用模型文案时才记录模型，避免详情页把模板文案标成“AI 写的”
    model: copyByModel.value && script ? cfg?.model : undefined,
    // 每条作品独立种子：同品类不同任务会轮换镜头顺序，不再完全雷同
    storySeed: `${Date.now()}`,
    usedImgs: usedImgs.length ? usedImgs : undefined,
    // 模板占位填写值：预览与成片共用同一份，未填的句子由 videoView 走定性兜底
    placeholderValues: Object.keys(effFills.value).length ? { ...effFills.value } : undefined,
    prompt: prompt.value, ratio: ratio.value, duration: duration.value, style: style.value,
    status: '已完成'
  })
  generating.value = false
  const info = videoView(rec).copyInfo
  const copyNote = info.source === 'model' && (info.dropped || info.rejected)
    ? `；模型文案 ${info.rejected ? `${info.rejected} 条与画面品类冲突已回退、` : ''}${info.dropped} 条未匹配到镜头`
    : ''
  toast(rec?.thumbDropped
    ? `视频已生成；本地存储空间不足，封面图未保存${copyNote}`
    : !store.user ? '视频生成完成，访客作品仅在本次会话保留' : `视频生成完成，已保存到我的视频作品${copyNote}`, 'info', copyNote ? 5200 : 2600)
  playing.value = rec
}

// —— 作品 ——
const playing = ref(null)
const recent = computed(() => store.videos.slice(0, 4))
function removeVideo(v) { if (window.confirm(`确定删除「${v.title}」吗？`)) { store.removeVideo(v.id); toast('作品已删除') } }

const heading = computed(() => ({ template: '模板参数设置', text: '描述你想生成的视频', image: '上传图片生成视频' }[mode.value]))
</script>

<template>
  <div class="video-creator">
    <div class="mode-tabs">
      <button :class="{ active: mode === 'template' }" @click="setMode('template')"><Clapperboard :size="17"/>模板创作</button>
      <button :class="{ active: mode === 'text' }" @click="setMode('text')"><Type :size="17"/>文生视频</button>
      <button :class="{ active: mode === 'image' }" @click="setMode('image')"><ImagePlus :size="17"/>图生视频</button>
    </div>

    <!-- 模板 + 样片预览 -->
    <transition name="fade-slide" mode="out-in">
      <div v-if="mode === 'template'" key="tpl" class="tpl-layout">
        <div class="tpl-main"><div class="tpl-scroll">
          <div v-if="filterKinds" class="chip-group tpl-filter">
            <button v-for="k in ['全部', '助农', '文旅']" :key="k" class="choice-chip" :class="{ chosen: kindFilter === k }" @click="kindFilter = k">{{ k }}</button>
          </div>
          <TransitionGroup name="list" tag="div" class="template-grid">
            <div v-for="t in visibleTemplates" :key="t.name" class="template-card" :class="{ picked: selected.name === t.name }" role="button" tabindex="0" @click="choose(t)" @keydown.enter="choose(t)">
              <div class="template-cover dy-cover" :class="`dy-${t.layout}`" :style="{ background: `linear-gradient(160deg, ${t.palette[0]}, ${t.palette[1]})` }">
                <img class="cover-img" :src="tplCover(t)" :alt="t.name" decoding="async" draggable="false"><small>{{ t.kind }}</small>
                <div class="cover-hl"><i v-for="(l, i) in fillHeadline(t, effFills).split('\n')" :key="i">{{ l }}</i></div>
                <em class="tpl-plays"><Play :size="10" fill="#fff" stroke="none"/>{{ statsOf(t.name).plays }}</em>
                <em class="tpl-ratio">{{ t.ratio }} · {{ t.duration.replace(' ', '') }}</em>
              </div>
              <div class="template-info"><b>{{ t.name }}</b><small>{{ t.desc }}</small></div>
              <button class="tpl-fav" :class="{ on: store.isFav('template', t.name) }" :title="store.isFav('template', t.name) ? '取消收藏' : '收藏模板'" @click.stop="toggleTplFav(t)"><Heart :size="14" :fill="store.isFav('template', t.name) ? 'currentColor' : 'none'"/></button>
              <span v-if="selected.name === t.name" class="selected-dot">✓</span>
            </div>
          </TransitionGroup>
        </div></div>

        <aside class="sample-panel">
          <div class="sample-head">
            <div><span class="kicker">SAMPLE PREVIEW</span><h3>样片效果预览</h3></div>
            <span class="pill">{{ selected.kind }}模板</span>
          </div>
          <div class="sample-stage">
            <MockPlayer ref="player" :scenes="previewScenes" :palette="previewView.palette" :ratio="ratio" :meta="previewView.meta" :grade="style" :scene-ms="previewMs" badge="样片" :max-height="380" @scene="curScene = $event"/>
          </div>
          <div class="storyboard">
            <button v-for="(s, i) in previewScenes" :key="s.img || i" :class="{ active: curScene === i }" @click="player?.seek(i)">
              <img class="sb-thumb" :src="photo(s.img, true)" alt="" decoding="async">
              <span class="sb-copy"><small>镜头 {{ i + 1 }}</small><b>{{ plain(s.caption) }}</b></span>
            </button>
          </div>
          <div class="sample-tags">
            <div v-for="c in chips" :key="c.key" class="chip-wrap">
              <button class="tag-chip" :class="{ dark: c.dark, open: openChip === c.key }" :title="`点击修改${c.name}`" @click.stop="toggleChip(c, $event)">
                <component v-if="c.icon" :is="c.icon" :size="12"/>{{ c.label }}<ChevronDown :size="12" class="chev"/>
              </button>
              <transition name="menu">
                <div v-if="openChip === c.key" class="chip-menu" :class="{ grid: c.grid, right: menuRight }" @click.stop>
                  <small>{{ c.name }}</small>
                  <button v-for="o in c.options" :key="o.v" :class="{ on: o.v === c.value }" @click="pickChip(c, o.v)">{{ o.l }}<Check v-if="o.v === c.value" :size="12"/></button>
                </div>
              </transition>
            </div>
          </div>
          <p class="sample-note">点击上方标签可直接修改版式、配乐、画幅、时长和风格。样片仅为效果示意，实拍素材来自 Wikimedia Commons 开放授权图片。<button class="text-btn src-btn" @click="showCredits = !showCredits">{{ showCredits ? '收起来源' : '查看来源' }}</button></p>
          <transition name="fade-slide">
            <ul v-if="showCredits" class="credit-list">
              <li v-for="(s, i) in previewScenes" :key="s.img || i"><span>镜头{{ i + 1 }}</span><a :href="credits[s.img]?.source" target="_blank" rel="noopener">{{ credits[s.img]?.author }}</a><em>{{ credits[s.img]?.license }}</em></li>
            </ul>
          </transition>
        </aside>
      </div>
    </transition>

    <!-- 参数面板 -->
    <div class="panel creator-panel">
      <div class="panel-heading">
        <div><h2>{{ heading }}</h2><p>{{ api ? (copyByModel ? '文案由你接入的模型生成，画面为本地合成演示' : '文案与画面均由本地模板生成，不调用模型') : '本页面仅模拟视频生成流程' }}</p></div>
        <WandSparkles :size="22" :class="`accent-${accent}`"/>
      </div>

      <!-- 图生视频：上传区独占整行，识别结果与产地信息依次排在下方 -->
      <div v-if="mode === 'image'" class="img-upload">
        <transition name="fade-slide">
          <div v-if="mode === 'image'" class="upload-box" :class="{ 'has-file': uploads.length }">
            <!-- 未上传时输入框铺满整个盒子；已上传后用下方“继续添加”按钮触发同一个 input -->
            <input v-if="!uploads.length" type="file" :accept="IMAGE_ACCEPT" multiple @change="upload">
            <div v-if="uploads.length" class="uploaded-list">
              <div v-for="(u, i) in uploads" :key="u.key" class="uploaded-item">
                <img :src="u.dataUrl" :alt="`第 ${i + 1} 张上传图`">
                <span class="upload-order">{{ i + 1 }}</span>
                <button type="button" class="remove-file" :title="`删除第 ${i + 1} 张图片`" :aria-label="`删除第 ${i + 1} 张图片`" @click.stop.prevent="removeUpload(i)"><Trash2 :size="14"/></button>
              </div>
              <button v-if="uploads.length < MAX_UPLOAD" type="button" class="upload-more" @click="pickMore">
                <ImagePlus :size="20"/><small>继续添加<br>{{ uploads.length }}/{{ MAX_UPLOAD }}</small>
              </button>
            </div>
            <div v-else class="upload-placeholder"><ImagePlus :size="30"/><b>点击上传图片（最多 {{ MAX_UPLOAD }} 张）</b><small>支持 JPG、PNG、WebP 等格式，单张不超过 {{ MAX_UPLOAD_MB }}MB；分镜按上传顺序使用</small></div>
            <input ref="uploadInput" class="upload-input-hidden" type="file" :accept="IMAGE_ACCEPT" multiple @change="upload">
          </div>
        </transition>

        <p v-if="!uploads.length" class="img-hint">上传后自动识别品类，识别不准可随时改选</p>
        <template v-else-if="isAgri">
          <!-- 识图结果：品类决定文案、价格和实拍素材，可手动纠正 -->
          <div class="detect-row">
            <Sparkles :size="15" class="detect-spark"/>
            <span class="detect-label">AI 识别</span>
            <b v-if="detecting" class="detect-name">识别中…</b>
            <b v-else-if="product" class="detect-name">
              识别为 {{ product.emoji }} {{ product.name }}<em v-if="detectInfo" class="detect-conf">（置信度 {{ detectPct }}%）</em>
            </b>
            <template v-else-if="detectPending">
              <b class="detect-name">可能是 {{ detectPending.emoji }} {{ detectPending.name }}</b>
              <small class="detect-low">置信度 {{ Math.round(detectPending.confidence * 100) }}%，确认一下</small>
              <button type="button" class="detect-confirm" @click="confirmPending">确认是 {{ detectPending.name }}</button>
            </template>
            <b v-else class="detect-name">未识别，请选择</b>
            <select v-model="productId" :disabled="detecting" @change="onProductPick" aria-label="识别到的农产品，可修改">
              <option value="" disabled>请选择品类</option>
              <option v-for="p in baseProducts" :key="p.id" :value="p.id">{{ p.emoji }} {{ p.name }}</option>
            </select>
          </div>

          <!-- 产地 / 规格 / 价格：跟随识别结果预填，可自行修改，生成时同步到成片 -->
          <div v-if="preview && product" class="product-fields">
            <label>产地<input v-model="originOverride" maxlength="20" placeholder="例如：陕西 · 洛川"></label>
            <label>规格<input v-model="specOverride" maxlength="16" placeholder="例如：5斤装"></label>
            <label>价格<span class="price-wrap">¥<input v-model="priceOverride" maxlength="8" placeholder="例如：29.9"></span></label>
          </div>
          <p v-else-if="!detecting" class="img-hint">识别结果只作为品类候选，可在上方下拉框改选，或换一张主体更清晰的图片。</p>
        </template>
        <p v-else class="img-hint">当前为文旅模板，不启用农产品识别；直接填写下方画面描述即可。</p>
      </div>

      <label class="field-label">
        {{ mode === 'image' ? '画面动态描述' : '视频创意描述' }}
        <textarea v-model="prompt" :rows="mode === 'image' ? 3 : 4" :maxlength="PROMPT_MAX" :placeholder="mode === 'image' ? '希望图片中的哪些元素动起来？' : '描述画面、主体、镜头和氛围…'"></textarea>
        <small class="field-count" :class="{ over: prompt.length >= PROMPT_MAX }">已输入 {{ prompt.length }}/{{ PROMPT_MAX }} 字{{ prompt.length >= PROMPT_MAX ? '，已达上限，超出部分不会保存' : '' }}</small>
      </label>
      <div v-if="mode === 'text'" class="example-row">
        <span><Lightbulb :size="13"/>试试示例：</span>
        <button v-for="e in examples" :key="e" class="choice-chip" @click="prompt = e">{{ e.slice(0, 14) }}…</button>
      </div>

      <div class="form-grid three">
        <label>视频比例<select v-model="ratio"><option>9:16</option><option>16:9</option><option>1:1</option></select></label>
        <label>视频时长<select v-model="duration"><option v-for="v in durationOptions" :key="v">{{ v }}</option></select></label>
        <label>视频风格<select v-model="style"><option>清新自然</option><option>电影质感</option><option>活力宣传</option><option>纪实风格</option><option>国风人文</option></select></label>
      </div>

      <!-- 分辨率：只列当前视频模型真实支持的档位，切换模型时自动刷新 -->
      <div v-if="videoResolutions.length" class="form-grid resolution-row">
        <label class="full">生成分辨率
          <select v-model="resolution">
            <option v-for="r in videoResolutions" :key="r" :value="r">{{ r }}</option>
          </select>
          <small class="resolution-hint">
            当前视频模型 {{ videoApi?.model || '未接入' }} 支持：{{ videoResolutions.join(' / ') }}
            <template v-if="!cap.supported">（未接入视频模型时，此设置仅对本地合成为参考）</template>
          </small>
        </label>
      </div>

      <!-- 模板创作：选择农产品 + 产地/规格/价格，生成时替换模板里的对应内容 -->
      <div v-if="mode === 'template' && isAgri" ref="productField" class="product-fields" :class="{ 'flash-attn': productFlash }">
        <label>{{ tplPicker?.label || '农产品种类' }}
          <select v-model="productId" @change="onProductPick">
            <option value="">不指定（用模板默认文案）</option>
            <option v-for="p in pickerProducts" :key="p.id" :value="p.id">{{ p.emoji }} {{ p.name }}</option>
          </select>
        </label>
        <template v-if="product">
          <label>{{ tplPicker?.originLabel || '产地' }}<input v-model="originOverride" maxlength="20" :placeholder="`例如：${product.origin}`"></label>
          <template v-if="!selected.noCart">
            <label>规格<input v-model="specOverride" maxlength="16" placeholder="例如：5斤装"></label>
            <label>价格<span class="price-wrap">¥<input v-model="priceOverride" maxlength="8" placeholder="例如：29.9"></span></label>
          </template>
        </template>
      </div>

      <!-- 文旅模板：目的地名称 + 地址，随模板切换（景区 / 古镇 / 美食 / 路线……） -->
      <div v-if="mode === 'template' && !isAgri && spotOptions.length" class="product-fields">
        <label>{{ tplPicker.label }}
          <select v-model="spotSel">
            <option v-for="o in spotOptions" :key="o[0]" :value="o[0]">{{ o[0] }}</option>
            <option value="__custom">自定义…</option>
          </select>
        </label>
        <label v-if="spotCustom">自定义{{ tplPicker.label }}<input v-model="spotName" maxlength="16" :placeholder="`例如：${spotOptions[0][0]}`"></label>
        <label>{{ tplPicker.addrLabel }}<input v-model="spotAddr" maxlength="20" :placeholder="`例如：${spotOptions[0][1]}`"></label>
      </div>

      <!-- 模板数据占位：用模板默认文案时填写，填一次全局生效 -->
      <div v-if="visibleFills.length && !(isAgri && product)" class="product-fields">
        <label v-for="f in visibleFills" :key="f.key">
          {{ f.label }}
          <span class="price-wrap">
            <input :value="fillValues[f.key] || ''" :placeholder="f.hint" :maxlength="f.max || 16"
                   @input="setFill(f.key, $event.target.value)">
            <em v-if="f.unit" class="fill-unit">{{ f.unit }}</em>
          </span>
        </label>
      </div>
      <p v-if="visibleFills.length && !(isAgri && product)" class="fill-tip">
        占位数据可不填：不填的整句会改用定性描述，不会编造数字。每项已按上限限长，超出部分不会保存。
      </p>

      <!-- API 接入状态：没接 API 时明确告知体验不完整 -->
      <div class="api-state" :class="{ ready: api }">
        <component :is="api ? PlugZap : Info" :size="15"/>
        <span v-if="api">已接入 <b>{{ api.provider }} · {{ api.model }}</b>，{{ copyBlock || (copyMode === 'api' ? '文案会调用该模型生成。' : '文案当前使用本地模板，不调用模型。') }}</span>
        <span v-else>未接入自定义 API：当前成片为本地模板模拟，不会调用大模型，<b>体验不完整</b>。</span>
        <button class="text-btn" @click="router.push('/models')">{{ api ? '管理 API' : '去接入 API' }}</button>
      </div>

      <!-- 文案方式：本地文案 / 调用 API 模型（未接入模型时不可选） -->
      <div class="render-mode">
        <span class="render-label">文案方式</span>
        <button class="render-chip" :class="{ on: copyMode === 'local' }" @click="setCopyMode('local')">本地文案 · 不调用模型</button>
        <button class="render-chip" :class="{ on: copyMode === 'api', blocked: !!copyBlock }" :aria-disabled="!!copyBlock" :title="copyBlock || '调用已接入的模型写分镜文案，并按镜头槽位校验'" @click="setCopyMode('api')">API 模型生成</button>
        <small class="render-hint" :class="{ ok: copyByModel && !copyBlock }">{{ copyHint }}</small>
      </div>

      <!-- 成片方式：本地合成 / 调用 API 真实生成（与文案方式相互独立） -->
      <div v-if="api" class="render-mode">
        <span class="render-label">成片方式</span>
        <button class="render-chip" :class="{ on: videoMode === 'local' }" @click="setVideoMode('local')">本地合成 · 几秒</button>
        <button class="render-chip" :class="{ on: videoMode === 'api', blocked: !!videoBlock }" :aria-disabled="!!videoBlock" :title="videoBlock || '调用 API 生成真实视频，通常 1–5 分钟'" @click="setVideoMode('api')">API 真实生成 · 1–5 分钟</button>
        <small class="render-hint" :class="{ ok: !videoBlock }">{{ videoHint }}</small>
      </div>

      <!-- 配音：只在 API 真实生成时可选；视频模型始终无声，配音由我们按字幕合成 -->
      <div v-if="api && videoMode === 'api'" class="render-mode">
        <span class="render-label">配音</span>
        <button class="render-chip" :class="{ on: !voiceOn && !modelAudio }" @click="setVoice('off')">无声</button>
        <button class="render-chip" :class="{ on: voiceOn, blocked: !!voiceBlock }" :aria-disabled="!!voiceBlock" :title="voiceBlock || '按字幕逐句配音'" @click="setVoice('tts')">按字幕配音</button>
        <button class="render-chip" :class="{ on: modelAudio }" title="视频模型自己生成口播和字幕" @click="setVoice('model')">使用视频模型音频</button>
        <template v-if="voiceOn">
          <select v-model="ttsVoice" class="tts-input" title="本次配音的音色">
            <option v-for="v in voiceList" :key="v[0]" :value="v[0]">{{ v[1] }}</option>
          </select>
        </template>
        <small class="render-hint" :class="{ ok: voiceOn || modelAudio }">{{ modelAudio
          ? '使用视频模型音频：文案模型按模板写好口播文案，作为提示词交给视频模型；视频模型负责口播并在画面里生成字幕，我们不再叠加字幕（只有一套字幕）。模型生成的字幕可能出现错字。'
          : voicePref === 'tts' && voiceBlock ? voiceBlock
          : (voiceOn
            ? `语音模型：${ttsApi.provider} · ${ttsApi.model}（在模型服务中心切换）。视频模型仍然无声生成，配音按字幕逐句合成，声音与字幕一一对应，画面里不会出现第二套字幕。`
            : '无声成片：视频模型不生成声音，避免模型自己编口播并烧进字幕。') }}</small>
      </div>

      <button class="btn btn-primary wide gen-btn" :disabled="generating" @click="generate">
        <span v-if="generating" class="gen-fill" :style="{ width: progress + '%' }"></span>
        <LoaderCircle v-if="generating" class="spin" :size="18"/><WandSparkles v-else :size="18"/>
        <span class="gen-label">{{ generating ? `${stepText}… ${progress}%` : videoMode === 'api' ? '生成真实视频（较慢）' : '开始生成视频' }}</span>
      </button>
      <p class="disclaimer">{{ videoMode === 'api' ? '将调用你接入的视频模型真实生成，通常需要 1–5 分钟；按服务商计费。' : (api && copyMode === 'api' ? '文案会调用你配置的 API；成片画面仍由本地素材合成，不会产生视频模型费用。' : '文案由本地模板生成，不会调用任何模型，也不会产生费用。') }}</p>
    </div>

    <!-- 最近作品 -->
    <div class="section-title">
      <div><h2>我的视频作品</h2><p>点击作品即可播放预览</p></div>
      <button class="text-btn" @click="router.push('/profile/videos')">管理全部 {{ store.videos.length }} 个作品 <ChevronRight :size="15"/></button>
    </div>
    <TransitionGroup v-if="recent.length" name="list" tag="div" class="video-list">
      <div v-for="v in recent" :key="v.id" class="video-row clickable" @click="playing = v">
        <VideoCover :video="v"/>
        <div class="video-meta"><b>{{ v.title }}</b><small>{{ v.type }} · {{ videoView(v).ratio }} · {{ v.date }}</small></div>
        <span class="status"><CheckCircle2 :size="14"/> {{ v.status }}</span>
        <button class="icon-btn" title="删除" @click.stop="removeVideo(v)"><Trash2 :size="16"/></button>
      </div>
    </TransitionGroup>
    <div v-else class="empty-state">还没有作品，开始制作你的第一条视频吧。</div>

    <VideoPlayerModal :video="playing" @close="playing = null"/>
    <VideoProgress :open="videoTask.open" :elapsed="videoTask.elapsed" :message="videoTask.message" :provider="cap.label" :error="videoTask.error" @cancel="cancelVideoTask" @close="videoTask.open = false"/>
  </div>
</template>

<style scoped>
/* 已上传图片：缩略图按上传顺序排列，删除按钮固定盖在右上角，保证始终可以点中 */
.uploaded-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px;
  width: 100%;
}
.uploaded-item {
  position: relative;
  width: 92px;
  height: 92px;
  border-radius: 12px;
  overflow: hidden;
  background: #eef3ec;
  box-shadow: 0 2px 8px rgba(20, 60, 30, .12);
}
.uploaded-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
.upload-order {
  position: absolute;
  left: 6px;
  bottom: 6px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: rgba(0, 0, 0, .55);
  color: #fff;
  font-size: 11px;
  line-height: 18px;
  text-align: center;
}
.uploaded-item .remove-file {
  position: absolute;
  top: 4px;
  right: 4px;
  z-index: 5;
  pointer-events: auto;
}
.upload-more {
  width: 92px;
  height: 92px;
  border: 1px dashed #b9cdb7;
  border-radius: 12px;
  background: #f7faf5;
  color: #5f8a5c;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 12px;
  line-height: 1.25;
  cursor: pointer;
}
.upload-more:hover { border-color: #7fb079; background: #f0f7ed; }
.upload-input-hidden {
  position: absolute;
  inset: auto;
  left: -9999px;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.upload-box.has-file { display: block; padding: 0; }
/* 图生视频顶部：上传区独占整行，识别结果与产地信息依次排在下方 */
.img-upload { margin-bottom: 17px; }
.img-upload .upload-box { margin-bottom: 0; }
.img-hint { margin: 8px 2px 0; color: #7d8e83; font-size: 11.5px; line-height: 1.7; }
.img-upload .detect-row { margin: 10px 0 0; }
.img-upload .product-fields { margin: 10px 0 0; }
/* 输入字数提示 */
.field-count { display: block; margin-top: 4px; color: #8a9a88; font-size: 11px; text-align: right; }
.field-count.over { color: #d9863b; }
/* 不可用的模式按钮：仍可点击，用弱化样式提示“可点但需先满足条件” */
.render-chip.blocked { opacity: .55; cursor: help; }
/* 点击“API 模型生成”后高亮农产品字段，告诉用户下一步点哪里 */
.flash-attn { border-radius: 12px; animation: flashAttn 1.8s ease; }
@keyframes flashAttn {
  0%, 100% { box-shadow: 0 0 0 0 rgba(217, 134, 59, 0); }
  30% { box-shadow: 0 0 0 3px rgba(217, 134, 59, .55); }
  65% { box-shadow: 0 0 0 3px rgba(217, 134, 59, .25); }
}

/* 识图结果条 */
.detect-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: -4px 0 16px;
  padding: 10px 13px;
  border-radius: 12px;
  background: #f1f8f1;
  border: 1px solid #dbebdb;
  font-size: 11px;
  color: #5d7163;
}
.detect-spark { color: #3f8455; flex: none; }
.detect-label { color: #7d9084; }
.detect-name { font-size: 12px; color: #24402c; }
.detect-row select {
  padding: 5px 9px;
  border-radius: 8px;
  border: 1px solid #d3e3d5;
  background: #fff;
  font-size: 11px;
  color: #33513d;
}
.detect-row small { color: #8b9a91; }
.detect-conf { font-style: normal; font-weight: 400; color: #5f7a66; margin-left: 2px; }
.detect-low { font-size: 10.5px; }
.detect-confirm {
  border: 1px solid #8bb89a;
  background: #fff;
  color: #2f6b45;
  border-radius: 8px;
  padding: 4px 9px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background .2s, border-color .2s;
}
.detect-confirm:hover { background: #eaf3eb; border-color: #6da57e; }

/* API 接入状态条 */
.api-state {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  margin: 4px 0 12px;
  padding: 9px 12px;
  border-radius: 11px;
  background: #fdf6ec;
  border: 1px solid #f3e2c8;
  color: #8a6a3a;
  font-size: 11px;
}
.api-state.ready { background: #f1f8f1; border-color: #dbebdb; color: #4c6a55; }
.api-state b { font-weight: 700; }
.api-state .text-btn { margin-left: auto; color: inherit; }

/* 成片方式切换 */
.render-mode {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  font-size: 11px;
  color: #5d7163;
}
.render-label { color: #7d9084; }
.render-chip {
  border: 1px solid #d8e4da;
  background: #fff;
  color: #4d6155;
  border-radius: 20px;
  padding: 7px 12px;
  font-size: 11px;
}
.render-chip.on { background: #eaf3eb; border-color: #a7c8ad; color: #2f6b45; font-weight: 600; }
.render-chip:disabled { opacity: .5; cursor: not-allowed; }
.render-hint { width: 100%; color: #93a096; font-size: 10px; }
.render-hint.ok { color: #6f8a76; }

/* 产地 / 规格 / 价格 */
.product-fields { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 16px; }
.product-fields label { display: flex; flex-direction: column; gap: 5px; font-size: 10px; color: #7d9084; flex: 1; min-width: 130px; }
.product-fields input { border: 1px solid #dbe7dd; border-radius: 9px; padding: 8px 10px; font-size: 12px; color: #33513d; background: #fff; }
.product-fields select { border: 1px solid #dbe7dd; border-radius: 9px; padding: 8px 10px; font-size: 12px; color: #33513d; background: #fff; }
.product-fields input:focus { outline: none; border-color: #a7c8ad; box-shadow: 0 0 0 3px #e8f2e9; }
.price-wrap { display: flex; align-items: center; gap: 4px; border: 1px solid #dbe7dd; border-radius: 9px; padding: 0 10px; background: #fff; color: #8b9a91; font-size: 12px; }
.price-wrap input { border: 0; padding: 8px 0; flex: 1; }
.price-wrap input:focus { box-shadow: none; }
.fill-unit { font-style: normal; color: #8b9a91; }
.fill-tip { margin: -8px 0 14px; font-size: 11px; color: #8b9a91; }

.tts-input { height: 30px; padding: 0 10px; border: 1px solid #d8e4da; border-radius: 16px; font-size: 12px; background: #fff; color: #33463a; max-width: 180px; }
</style>
