// 用用户接入的 API 真实生成视频（异步任务：提交 → 轮询 → 拿视频地址）
// 支持协议：火山方舟 Seedance、MiniMax（v1 海螺/01 系列 + v2 H3 系列）、通用 /videos 协议
import { apiBase, request, isVideoModel } from './llm.js'
import { minimaxApiVersion, videoModelSupportsImage, videoModelSpec } from '../data/videoModels.js'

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

/** 兜底钳制：仅用于未知/通用接口（UI 上的 15/30 秒是本地合成时长，通用接口上限按 10 秒） */
export const clampVideoDuration = d => Math.min(10, Math.max(5, parseInt(d, 10) || 5))

/**
 * 解析实际分辨率：
 * 1) 用户选的值若在模型支持档位内 → 直接用
 * 2) 否则取该模型的默认档（第一个）
 * 3) 模型无档位信息时回退 720p
 */
export function resolveVideoResolution(cfg, resolution) {
  const list = supportedResolutions(cfg)
  const want = String(resolution || '').toLowerCase()
  if (want && list.some(r => r.toLowerCase() === want)) {
    return list.find(r => r.toLowerCase() === want)
  }
  return list[0] || '720p'
}

/**
 * 该模型支持的分辨率档位（按服务商 / 模型名推导，只返回真实支持的）
 * Seedance 系返回小写（720p），MiniMax 系列返回大写（768P/1080P/2K）
 */
export function supportedResolutions(cfg) {
  const model = String(cfg?.model || '')
  const cap = videoCapability(cfg)

  // ① 配置里显式保存了该模型支持的档位（例如用户手填 / 上次从网关错误里解析到的）
  const saved = Array.isArray(cfg?.resolutions) ? cfg.resolutions.filter(Boolean) : []
  if (saved.length) return saved

  // ② Seedance：按代际给档位（不含的档位一律不显示，避免选了报 400）
  if (/seedance/i.test(model)) {
    if (/seedance-2[._-][56]/i.test(model)) return ['480p', '768P', '1080p', '2K']
    if (/seedance-2/i.test(model)) return ['480p', '720p', '1080p']
    if (/-lite-|-fast-/i.test(model)) return ['480p', '720p']
    return ['480p', '720p', '1080p']
  }

  // ③ MiniMax：按 spec 定义的档位
  if (cap.provider === 'minimax') {
    const spec = videoModelSpec('MiniMax', model)
    return Array.isArray(spec.resolutions) && spec.resolutions.length ? spec.resolutions : ['768P']
  }

  // ④ 其它网关模型（如 token01 上的 MiniMax-H3-30s 等）：按网关常见档位给，
  //    注意是 768P 不是 720p —— 之前写 720p 导致「支持 768P 却被识别成 720p」。
  return ['480p', '768P', '1080p', '2K']
}

/**
 * 从网关错误信息里解析它认可的分辨率档位。
 * 例：「resolution must be 480p, 768P, 1080p or 2K」→ ['480p','768P','1080p','2K']
 * 用于把服务商真实约束同步回 UI，并自动重试，避免用户手工猜。
 */
export function parseAllowedResolutions(message) {
  const msg = String(message || '')
  if (!/resolution/i.test(msg)) return []
  const m = msg.match(/resolution[^:：]*?(?:must be|be one of|应为|必须是)\s*([^)）;；.。]+)/i)
  if (!m) return []
  const found = m[1]
    .split(/\s*(?:,|，|\/|\bor\b|或|、)\s*/i)
    .map(s => s.trim().replace(/^["'`]|["'`]$/g, ''))
    .filter(s => /^(?:\d{3,4}[pP]|[0-9]+k|2K|4K)$/i.test(s))
  return [...new Set(found)]
}

/**
 * 按「所选模型真实能力」解析时长，而不是一律钳到 10 秒。
 * 例：MiniMax H3 支持 4–15 秒，选 15 秒就应给 15 秒；海螺固定 6/10 秒则就近取整。
 */
export function resolveVideoDuration(cfg, duration) {
  const sec = parseInt(duration, 10) || 10
  const cap = videoCapability(cfg)
  if (cap.provider === 'minimax') {
    const spec = videoModelSpec('MiniMax', cfg.model)
    if (Array.isArray(spec.durations) && spec.durations.length) {
      return spec.durations.reduce((best, d) => (Math.abs(d - sec) < Math.abs(best - sec) ? d : best), spec.durations[0])
    }
    return Math.min(spec.maxSec, Math.max(spec.minSec, sec))
  }
  // Seedance 系（官方 Ark 与聚合网关）支持 4–15 秒，不要压到 10 秒
  if (cap.provider === 'ark' || /seedance/i.test(String(cfg?.model || ''))) {
    return Math.min(15, Math.max(4, sec))
  }
  // 通用 /videos 协议（含 token01 等网关）：
  // 按用户设定时长直接透传（H3 系列支持 4–15 秒），不再一刀切压到 10 秒。
  // 仅当模型明确只支持 6/10 秒时才就近收敛，避免用户设 15 秒却给 10 秒。
  return Math.min(15, Math.max(4, sec))
}

/** 是否为火山方舟「官方」域名（只有官方域名才支持 /api/v3/contents/generations/tasks 原生协议） */
const isOfficialArk = base => /(^|\.)ark\.cn-[a-z]+\.volces\.com$|(^|\.)ark\.[a-z-]+\.bytepluses\.com$/i.test(
  String(base || '').replace(/^https?:\/\//i, '').split('/')[0]
)

export function videoCapability(cfg) {
  if (!cfg?.baseUrl || !cfg?.apiKey) return { supported: false, supportsImage: false, label: '未接入视频模型' }
  const base = apiBase(cfg)
  const model = String(cfg.model || '')
  // 用户显式选择的协议优先（聚合网关路径千差万别，必须允许手动指定）
  const forced = String(cfg.protocol || 'auto')

  if (forced === 'ark' || forced === 'minimax-v1' || forced === 'minimax-v2' || forced === 'videos') {
    const map = {
      ark: { provider: 'ark', label: '火山方舟 · Seedance（原生协议）' },
      'minimax-v1': { provider: 'minimax', version: 'v1', label: 'MiniMax · 海螺（v1 接口）' },
      'minimax-v2': { provider: 'minimax', version: 'v2', label: 'MiniMax · H3 系列（v2 接口）' },
      videos: { provider: 'generic', label: 'OpenAI 兼容 /videos' }
    }
    const hit = map[forced]
    return {
      supported: true,
      supportsImage: forced === 'ark'
        ? !/-t2v-/i.test(model)
        : forced === 'minimax-v1' || forced === 'minimax-v2'
          ? videoModelSupportsImage('MiniMax', model)
          : !/(?:^|[^a-z])t2v/i.test(model),
      ...hit
    }
  }

  // ① 官方 Ark 域名：走原生 contents/generations/tasks 协议
  if (isOfficialArk(base) || (!cfg.protocol && /seedance|doubao[-\w]*video/i.test(model))) {
    return { supported: true, supportsImage: !/-t2v-/i.test(model), provider: 'ark', label: '火山方舟 · Seedance（官方）' }
  }

  // ② MiniMax 官方域名：按模型名分 v1/v2
  if (/minimax/i.test(base) || (!cfg.protocol && /^(minimax-h3|MiniMax-Hailuo|video-01)/i.test(model))) {
    const isVideoModelName = /^minimax-h3|hailuo|(?:^|[^a-z])t2v|(?:^|[^a-z])i2v|(?:^|[^a-z])s2v|minimax.*video/i.test(model)
    if (!isVideoModelName && !/^video-01/i.test(model)) return { supported: false, supportsImage: false, label: '请选择视频模型' }
    const version = minimaxApiVersion(model)
    return {
      supported: true,
      supportsImage: videoModelSupportsImage('MiniMax', model),
      provider: 'minimax',
      version: isVideoModelName ? version : 'v1',
      label: version === 'v2' ? 'MiniMax · H3 系列（v2 接口）' : 'MiniMax · 海螺（v1 接口）'
    }
  }

  // ③ 其它（token01.net 这类 OpenAI 兼容聚合网关）：一律走 /videos 通用协议。
  //    这里绝不能套 Ark 原生路径——网关没有 /api/v3/contents/... 这个路由，会 404。
  if (isVideoModel(model) || /^video-1$/i.test(model)) {
    return {
      supported: true,
      supportsImage: !/(?:^|[^a-z])t2v/i.test(model),
      provider: 'generic',
      label: '聚合网关 · 视频（OpenAI 兼容 /videos）'
    }
  }
  return { supported: false, supportsImage: false, label: '当前模型不是视频生成模型' }
}

const STYLE_BY_KIND = {
  // 不写「抖音/带货」等风格词：这类视频天生带大字幕，模型会照着往画面里画字
  文旅: '旅行纪实实拍，画面真实、镜头稳定、主体清晰，纯画面无文字',
  助农: '产地实拍宣传短片，画面真实、有产地实拍感、镜头稳定、主体清晰，纯画面无文字'
}

// 任务状态 → 中文提示。聚合网关（New API 等）会返回 unknown / not_start / in_progress 这类原始状态，
// 一律翻译成中文，不再把英文原样显示给用户
function phaseText(status = '') {
  const s = String(status).toLowerCase()
  if (!s || /unknown|not_?start|^null$|^none$/.test(s)) return '任务已提交，等待服务端开始生成…'
  if (/queue|pending|submitted|preparing|wait|排队/.test(s)) return '任务排队中…'
  if (/run|process|progress|generat|生成|processing|start/.test(s)) return '正在生成画面…'
  if (/success|succeed|complete|done|finish|完成/.test(s)) return '正在取回视频…'
  if (/fail|error|cancel/.test(s)) return '生成失败，正在获取原因…'
  return '正在生成中…'
}

const isFail = s => /fail|error|cancel/i.test(String(s))

/** MiniMax base_resp.status_code 的中文含义（v1 协议用 HTTP 200 承载业务错误） */
const MINIMAX_CODES = {
  0: '成功',
  1002: '触发限流，请稍后重试',
  1004: '账号鉴权失败，请检查 API Key',
  1008: '账户余额不足',
  1026: '提示词包含敏感内容',
  1027: '生成的视频包含敏感内容',
  2013: '参数不合法，请检查模型名 / 时长 / 分辨率',
  2049: 'API Key 无效'
}

function assertMinimaxOk(data, action) {
  const code = data?.base_resp?.status_code
  if (code === undefined || code === null) return data
  if (Number(code) === 0) return data
  const msg = data?.base_resp?.status_msg || ''
  throw new Error(`${action}失败：${MINIMAX_CODES[code] || msg || `错误码 ${code}`}${msg && MINIMAX_CODES[code] ? `（${msg}）` : ''} [${code}]`)
}

/**
 * 生成一段真实视频，返回可播放的视频地址
 * @param {object} cfg 视频模型配置
 * @param {{prompt:string, image?:string, kind?:string, ratio?:string, duration?:string}} input
 * @param {{onStatus?:Function, signal?:AbortSignal}} opts
 */
// 保持原调用方返回 URL 的约定；创作页还需要实际时长和分辨率。
export async function generateRealVideo(...args) {
  return (await generateVideoTask(...args)).url
}

export async function generateVideoTask(cfg, { prompt, image, kind = '助农', ratio = '9:16', duration, resolution = '', audio = false }, { onStatus = () => {}, signal } = {}) {
  const cap = videoCapability(cfg)
  if (!cap.supported) throw new Error('当前模型不是视频生成模型（支持：MiniMax H3 / 海螺、火山方舟 Seedance、通用 /videos 接口）')
  // 不支持图片入参时必须明确报错，不能悄悄丢掉上传图继续生成
  if (image && !cap.supportsImage) throw new Error('当前视频模型不支持首帧图片，图生视频请切换到 I2V / 海螺 / H3，或改用本地合成')

  // 按模型真实能力解析时长（H3 支持 4–15 秒，选 15 秒不再被压成 10 秒）
  signal?.throwIfAborted()
  const sec = resolveVideoDuration(cfg, duration)
  if (duration != null && sec !== parseInt(duration, 10)) throw new Error('该模型不支持所选时长')
  // 分辨率按模型支持档位解析（用户选择优先，未选则取该模型默认档）
  const res = resolveVideoResolution(cfg, resolution)
  // 比例按接口参数传给各家模型（H3 ratio、方舟 --ratio、通用 /videos ratio），不写进提示词
  const text = [
    String(prompt || '').trim(),
    // 比例/时长已通过接口参数传递，不再写进提示词（数字容易被画进画面）
    // 使用视频模型音频时要模型自己配字幕，去掉「纯画面无文字」
    audio ? (STYLE_BY_KIND[kind] || STYLE_BY_KIND.助农).replace(/，纯画面无文字$/, '') : (STYLE_BY_KIND[kind] || STYLE_BY_KIND.助农)
  ].filter(Boolean).join('\n')

  const ctx = { text, image, ratio, sec, resolution: res, onStatus, signal, audio }
  let url
  if (cap.provider === 'ark') url = await arkVideo(cfg, ctx)
  else if (cap.provider === 'minimax') {
    url = cap.version === 'v2'
      ? await minimaxVideoV2(cfg, ctx)
      : await minimaxVideoV1(cfg, { ...ctx, sec: minimaxV1Duration(cfg, sec) })
  } else url = await genericVideo(cfg, ctx)

  // 返回真实生效的时长与分辨率，供作品记录使用（避免记录写死“10 秒”与成片不符）
  return { url, seconds: sec, resolution: res, model: cfg.model }
}

/** 海螺 v1 只接受 6 / 10 秒，把解析后的时长收敛到接口合法值 */
function minimaxV1Duration(cfg, sec) {
  const spec = videoModelSpec('MiniMax', cfg.model)
  if (spec.maxSec >= 10 && sec >= 10) return 10
  return spec.minSec >= 10 ? spec.minSec : 6
}

async function poll(fetchStatus, { onStatus, signal, timeoutMs = 15 * 60 * 1000, intervalMs = 6000 }) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError')
    const st = await fetchStatus()
    onStatus({ phase: st.status || '', message: phaseText(st.status), elapsed: Date.now() - started })
    if (st.url) return st.url
    if (/^(success|succeeded|completed?|done|finished)$/i.test(st.status)) {
      if (st.retrieveFile) return ''
      throw new Error('视频任务已完成，但没有返回下载地址')
    }
    if (isFail(st.status)) throw new Error(st.message || '视频生成失败')
    await sleep(intervalMs, signal)
  }
  throw new Error('视频生成超时（超过 15 分钟），请稍后重试')
}

// —— 火山方舟 Seedance ——
// 官方唯一地址：POST https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks
// 很多人会把 Base URL 填成 /v1 或只填域名，导致 404 Invalid URL。
// 这里统一把 base 规范到 /api/v3，避免路径拼错。
function arkBase(cfg) {
  let base = apiBase(cfg).replace(/\/+$/, '')
  // 去掉末尾已有的一切版本段，再统一补 /api/v3
  base = base.replace(/\/(?:api\/)?v\d+$/i, '')
  // Agent Plan 专用通道（/api/plan/v3）保持不动
  if (/\/api\/plan\/v\d+$/i.test(apiBase(cfg))) return apiBase(cfg).replace(/\/+$/, '')
  return `${base}/api/v3`
}

async function arkVideo(cfg, { text, image, ratio, sec, onStatus, signal, audio = false }) {
  const root = arkBase(cfg)
  const arkCfg = { ...cfg, baseUrl: root }
  const content = [{ type: 'text', text: `${text} --ratio ${ratio} --duration ${sec}` }]
  if (image) content.push({ type: 'image_url', image_url: { url: image } })

  onStatus({ phase: 'submitting', message: '正在提交视频任务…' })
  const created = await request(arkCfg, '/contents/generations/tasks', { signal,
    method: 'POST',
    // Seedance 1.5 / 2.0 默认会生成配音（同样会带口播字幕），显式关闭；旧版本不发这个字段
    payload: /seedance-(1-5|2)/i.test(String(cfg.model || '')) ? { model: cfg.model, content, generate_audio: !!audio } : { model: cfg.model, content },
    timeout: 60000
  })
  const id = created?.id || created?.task_id || created?.data?.id
  if (!id) throw new Error('火山方舟没有返回任务 ID')

  return poll(async () => {
    const d = await request(arkCfg, `/contents/generations/tasks/${encodeURIComponent(id)}`, { signal, method: 'GET', timeout: 30000 })
    return {
      status: d?.status || d?.data?.status,
      url: d?.content?.video_url || d?.result?.video_url || d?.video_url || d?.data?.content?.video_url,
      message: d?.error?.message
    }
  }, { onStatus, signal })
}

// —— MiniMax v1：海螺 / 01 系列 ——
// 文档：POST /v1/video_generation（model + prompt [+ first_frame_image]）
//       GET  /v1/query/video_generation?task_id=xxx → status + file_id
//       GET  /v1/files/retrieve?file_id=xxx → file.download_url
async function minimaxVideoV1(cfg, { text, image, sec, resolution, onStatus, signal }) {
  const spec = videoModelSpec('MiniMax', cfg.model)
  // sec 已收敛为接口合法值（海螺只支持 6/10）
  const duration = sec >= 10 && spec.maxSec >= 10 ? 10 : (spec.minSec >= 10 ? spec.minSec : 6)
  // 用用户选择的分辨率（已按该模型支持档位校验），未选则用默认
  const res = resolution && spec.resolutions.includes(resolution)
    ? resolution
    : (spec.resolutions.includes('1080P') ? '1080P' : (spec.resolutions[0] || '768P'))

  const payload = {
    model: cfg.model || 'MiniMax-Hailuo-2.3',
    prompt: text,
    duration,
    resolution: res
  }
  if (image) payload.first_frame_image = image

  onStatus({ phase: 'submitting', message: `正在提交 ${cfg.model} 视频任务…` })
  const created = await request(cfg, '/video_generation', { signal, method: 'POST', payload, timeout: 60000 })
  assertMinimaxOk(created, '提交视频任务')
  const id = created?.task_id || created?.data?.task_id
  if (!id) throw new Error('MiniMax 没有返回 task_id（请检查 Base URL 是否为 /v1 结尾，以及账号是否已开通该视频模型）')

  let fileId = ''
  const url = await poll(async () => {
    const d = await request(cfg, `/query/video_generation?task_id=${encodeURIComponent(id)}`, { signal, method: 'GET', timeout: 30000 })
    assertMinimaxOk(d, '查询视频任务')
    const status = d?.status || d?.data?.status
    fileId = d?.file_id || d?.data?.file_id || fileId
    return {
      status, retrieveFile: true,
      url: d?.download_url || d?.data?.download_url,
      message: d?.base_resp?.status_msg
    }
  }, { onStatus, signal })
  if (url) return url
  if (!fileId) throw new Error('MiniMax 任务成功但没有返回文件 ID (file_id)')

  onStatus({ phase: 'fetching', message: '正在取回视频…' })
  const file = await request(cfg, `/files/retrieve?file_id=${encodeURIComponent(fileId)}`, { signal, method: 'GET', timeout: 30000 })
  assertMinimaxOk(file, '取回视频')
  const download = file?.file?.download_url || file?.data?.file?.download_url
  if (!download) throw new Error('取回视频失败：没有 download_url')
  return download
}

// —— MiniMax v2：H3 系列 ——
// 文档：POST /v2/video_generation（model + content[] + resolution + duration [+ ratio]）→ { task_id }
//       GET  /v2/query/video_generation/{task_id} → task.status + task.content.url
// 注意：v2 的 base 不带 /v1，需从 baseUrl 里剥掉版本段
async function minimaxVideoV2(cfg, { text, image, ratio, sec, resolution, onStatus, signal, audio = false }) {
  const spec = videoModelSpec('MiniMax', cfg.model)
  const duration = Math.min(spec.maxSec, Math.max(spec.minSec, sec))
  // 用用户选择的分辨率（已按该模型档位校验），未选则默认 768P
  const res = resolution && spec.resolutions.includes(resolution) ? resolution : '768P'
  // t2va 场景 ratio 必填且不能是 adaptive；i2va 场景固定 adaptive
  const normalizedRatio = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'].includes(ratio) ? ratio : '16:9'

  const content = [{ type: 'text', text }]
  if (image) content.push({ type: 'image_url', image_url: { url: image }, role: 'first_frame' })

  const payload = {
    model: cfg.model,
    content,
    duration,
    resolution: res,
    ratio: image ? 'adaptive' : normalizedRatio,
    // 关闭模型自带配音：H3 生成有声视频时会自己编口播台词，并把台词作为小字幕烧进画面，
    // 和我们叠加的字幕形成“两层字幕”（实测乱码字、"5斤19.9果园直发划算"等都来自这里）。
    generate_audio: !!audio
  }

  onStatus({ phase: 'submitting', message: `正在提交 ${cfg.model} 视频任务…` })
  const root = apiBase(cfg).replace(/\/v\d+$/i, '')
  const created = await request({ ...cfg, baseUrl: root }, '/v2/video_generation', { signal, method: 'POST', payload, timeout: 60000 })
  const id = created?.task_id || created?.data?.task_id
  if (!id) throw new Error('MiniMax H3 没有返回 task_id（请确认账号已开通 H3 系列，且 Base URL 可用）')

  return poll(async () => {
    const d = await request({ ...cfg, baseUrl: root }, `/v2/query/video_generation/${encodeURIComponent(id)}`, { signal, method: 'GET', timeout: 30000 })
    const task = d?.task || d?.data?.task || d
    return {
      status: task?.status,
      url: task?.content?.url,
      message: task?.error?.message || task?.message
    }
  }, { onStatus, signal })
}

// —— 通用：POST {base}/videos → { id }，GET {base}/videos/{id} → { status, url } ——
// 聚合网关（token01 等）暴露 /videos，但参数要求并不统一：
//   · OpenAI 风格：size / seconds
//   · new-api 系：额外要求一级字段 resolution（小写 720p/1080p）+ duration
// 注意：只发认识的字段。多余的 content[] 会被网关判为 “unsupported field content”。
async function genericVideo(cfg, { text, image, ratio, sec, resolution, onStatus, signal }) {
  const size = ratio === '16:9' ? '1280x720' : ratio === '1:1' ? '1024x1024' : '720x1280'
  const safeRatio = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'].includes(ratio) ? ratio : '9:16'
  // resolution 由调用方按「模型支持的档位」传入，统一小写（网关要求 720p / 1080p / 480p / 4k）
  const res = String(resolution || '720p').toLowerCase()

  const body = {
    model: cfg.model,
    prompt: text,
    size,
    seconds: String(sec),
    ...(image ? { input_reference: image } : {}),
    resolution: res,
    duration: sec,
    ratio: safeRatio
  }

  onStatus({ phase: 'submitting', message: '正在提交视频任务…' })
  const created = await request(cfg, '/videos', { signal, method: 'POST', payload: body, timeout: 60000 })

  const id = created?.id || created?.task_id || created?.data?.id || created?.data?.task_id
  if (!id) {
    const hint = created?.error?.message || created?.message
    throw new Error(`视频接口没有返回任务 ID${hint ? `：${hint}` : ''}`)
  }

  return poll(async () => {
    const d = await request(cfg, `/videos/${encodeURIComponent(id)}`, { signal, method: 'GET', timeout: 30000 })
    const task = d?.task || d?.data?.task || d
    return {
      status: d?.status || d?.data?.status || task?.status,
      url: d?.url || d?.video_url || d?.output?.url || d?.content?.video_url || task?.content?.url,
      message: d?.error?.message || task?.error?.message || d?.fail_reason
    }
  }, { onStatus, signal })
}
