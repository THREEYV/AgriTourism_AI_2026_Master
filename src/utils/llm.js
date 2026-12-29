// 真实调用用户自定义的 OpenAI 兼容 API（POST {base}/chat/completions）
// 浏览器直连失败（跨域/网络）时会自动尝试本机代理 npm run proxy

const PROXY = 'http://127.0.0.1:8787'

export const apiBase = cfg => String(cfg?.baseUrl || '').trim().replace(/\/+$/, '')

export async function request(cfg, path, { method = 'POST', payload, signal, timeout = 60000 } = {}) {
  const base = apiBase(cfg)
  if (!base) throw new Error('未填写 API Base URL')
  if (!cfg.apiKey) throw new Error('未填写 API Key')

  const ctrl = new AbortController()
  signal?.throwIfAborted()
  const cancel = () => ctrl.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(() => ctrl.abort(), timeout)
  const headers = { Authorization: `Bearer ${cfg.apiKey}` }
  if (payload !== undefined) headers['Content-Type'] = 'application/json'
  const body = payload === undefined ? undefined : JSON.stringify(payload)

  try {
    let res
    try {
      res = await fetch(`${base}${path}`, { method, headers, body, signal: ctrl.signal })
    } catch (e) {
      signal?.throwIfAborted()
      if (e?.name === 'AbortError') throw new Error('请求超时')
      // 多半是浏览器跨域被拦截，走本机代理再试一次
      try {
        res = await fetch(`${PROXY}${path}`, {
          method,
          headers: { ...headers, 'x-llm-target': base },
          body,
          signal: ctrl.signal
        })
      } catch (e2) {
        signal?.throwIfAborted()
        if (e2?.name === 'AbortError') throw new Error('请求超时')
        throw new Error('请求失败：可能是跨域限制或地址不可达（可先运行 npm run proxy 走本地代理）')
      }
    }

    const text = await res.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch {}
    if (!res.ok) {
      const raw = data?.error?.message || data?.message || text.slice(0, 200)
      throw new Error(humanizeHttpError(res.status, raw))
    }
    return data
  } finally {
    signal?.removeEventListener('abort', cancel)
    clearTimeout(timer)
  }
}

/**
 * 把服务商返回的原始错误，翻译成“用户能直接照做”的一句话。
 * 关键场景：402 余额不足 / 401 密钥无效 / 429 限流 / 422 敏感内容。
 */
export function humanizeHttpError(status, raw) {
  const msg = String(raw || '')
  const code = (msg.match(/\((\d{3,5})\)/) || [])[1] || ''
  const detail = msg.replace(/\s*\(\d{3,5}\)\s*$/, '').trim()

  if (status === 402 || /insufficient.?balance|balance/i.test(msg) || code === '1008') {
    return `账户余额不足，请到服务商控制台充值后再试（HTTP 402${detail ? ` · ${detail}` : ''}）`
  }
  if (/invalid.?api.?key|unauthorized|authentication/i.test(msg) || status === 401 || code === '1004' || code === '2049') {
    return `API Key 无效或鉴权失败，请到「模型服务中心」重新填写（HTTP ${status}${detail ? ` · ${detail}` : ''}）`
  }
  if (status === 429 || /rate.?limit/i.test(msg) || code === '1002') {
    return `请求过于频繁（限流），请稍后再试（HTTP 429${detail ? ` · ${detail}` : ''}）`
  }
  if (status === 422 || /sensitive/i.test(msg) || code === '1026' || code === '1027') {
    return `提示词或生成内容被判定为敏感，请调整描述后重试（HTTP 422${detail ? ` · ${detail}` : ''}）`
  }
  if (status === 400 && /invalid.?param/i.test(msg)) {
    return `参数不合法，请检查模型名 / 时长 / 分辨率（HTTP 400${detail ? ` · ${detail}` : ''}）`
  }
  if (status === 400 && /resolution|unsupported|missing/i.test(msg)) {
    return `该网关要求的分辨率参数不匹配（HTTP 400 · ${detail || msg}）：请确认模型的可用分辨率档位（如 720p / 1080p）`
  }
  if (status === 404) {
    return `接口地址不存在（HTTP 404${detail ? ` · ${detail}` : ''}）：请检查 Base URL 是否为该服务商的官方地址，例如火山方舟应填 https://ark.cn-beijing.volces.com/api/v3`
  }
  return `HTTP ${status}${detail ? ' · ' + detail : ''}`
}

/** 拉取服务商支持的模型列表（GET {base}/models），保持接口返回的原始顺序 */
export async function listModels(cfg) {
  const data = await request(cfg, '/models', { method: 'GET', timeout: 30000 })
  const arr = Array.isArray(data?.data) ? data.data
    : Array.isArray(data?.models) ? data.models
      : Array.isArray(data) ? data
        : []
  const ids = arr
    .map(m => (typeof m === 'string' ? m : m?.id || m?.name || ''))
    .map(s => String(s).trim())
    .filter(Boolean)
  // 去重但保留接口顺序：排序会把其它服务商的模型排到前面，导致默认选中错误
  return [...new Set(ids)]
}

/**
 * 视频生成类模型的识别规则（宽松保留）。
 * 覆盖：seedance / kling / vidu / happyhorse / wan / hailuo / h3 / r2v / video-edit / omni…
 * 注意：
 *  · 不能因为带 image 就判成非视频（网关很多视频模型也带 image 后缀）
 *  · MiniMax 的 H3 系列不带 video/hailuo 字样，必须显式覆盖 minimax-h3 / 海螺家族
 */
const VIDEO_MODEL_RE = /hailuo|seedance|kling|vidu|sora|runway|veo|cogvideo|pika|happyhorse|dream-?machine|mochi|ltx|hunyuan-?video|wan-?\d|doubao|minimax-(?:h3|hailuo)|(?:^|[^a-z])(?:t2v|i2v|s2v|r2v|v2v)(?:[^a-z]|$)|video|omni|motion|animate/i

/** 明确的语言/语音/向量模型家族 —— 这些绝不该出现在视频模型下拉里 */
const NON_VIDEO_RE = /^(?:gpt-|chatgpt|o[1345](?:-|$)|claude|gemini|gemma|deepseek|glm|charglm|qwen|qvq|qwq|moonshot|kimi|ernie|hunyuan-(?:t|chat|large)|doubao-(?:pro|seed-?(?:1[-.]?6|oss|flash))$|minimax-(?:m|abab|text|speech)|tts|whisper|text-embedding|embedding|embed-|speech-|asr-|ocr-)/i

export const isVideoModel = id => VIDEO_MODEL_RE.test(String(id || ''))

/** 语音合成（TTS）模型：speech-02-hd / speech-2.6-turbo / tts-1 / gpt-4o-mini-tts / cosyvoice / sambert / seed-tts… */
const TTS_MODEL_RE = /speech|tts|t2a|cosyvoice|sambert|text-to-audio|voice-?(?:clone|design)?$|^voice|audio-?gen/i
/** 语音识别等「反方向」的音频模型，不能当成配音模型 */
const ASR_MODEL_RE = /asr|whisper|transcri|paraformer|sensevoice|stt|recogni|realtime|speech-?to-?text|embedding/i
export const isTtsModel = id => TTS_MODEL_RE.test(String(id || '')) && !ASR_MODEL_RE.test(String(id || ''))
/** 只保留语音合成模型，保持网关原始顺序 */
export function pickTtsModels(ids) {
  return (Array.isArray(ids) ? ids : []).filter(isTtsModel)
}
export const isLikelyNonVideoModel = id => NON_VIDEO_RE.test(String(id || ''))

/**
 * 只保留视频模型，保持网关原始顺序。
 * 判定：命中视频家族关键词 且 不是明确的语言/语音模型。
 */
export function pickVideoModels(ids) {
  const list = Array.isArray(ids) ? ids : []
  return list.filter(id => isVideoModel(id) && !isLikelyNonVideoModel(id))
}

/** 各服务商的文本模型前缀，用于在混合列表里挑出“属于这家”的模型 */
const PROVIDER_MODEL_HINTS = {
  OpenAI: /^(gpt|o[1345](?:-|$)|chatgpt|text-|davinci|whisper|tts)/i,
  DeepSeek: /^deepseek/i,
  MiniMax: /^minimax-(?!hailuo)|^abab|^speech|^embo/i,
  '通义千问': /^(qwen|qvq|qwq)/i,
  豆包: /^(doubao|ep-|seed-?oss)/i,
  '智谱 GLM': /^(glm|charglm|codegeex|embedding)/i,
  Kimi: /^(moonshot|kimi)/i,
  'Anthropic Claude': /^claude/i,
  'Google Gemini': /^(gemini|gemma)/i
}

/**
 * 按服务商筛选模型列表：
 * 1) 若列表里存在该服务商的模型，只保留这些（避免别的服务商的模型混进来被默认选中）
 * 2) 视频模型默认从文本列表里剔除（视频模型在“视频生成模型”里单独配置）
 * 3) 任何情况下都不会因为“空列表”把用户已有的填写值冲掉
 */
export function filterModelsForProvider(ids, provider, { keepVideo = false } = {}) {
  const list = Array.isArray(ids) ? ids : []
  if (keepVideo) return list.filter(isVideoModel)
  // 视频模型、语音合成模型都在各自的配置里单独选，不混进文本模型列表
  const textOnly = list.filter(id => !isVideoModel(id) && !isTtsModel(id))
  const hint = PROVIDER_MODEL_HINTS[provider]
  if (!hint) return textOnly
  const matched = textOnly.filter(id => hint.test(id))
  return matched.length ? matched : textOnly
}

/**
 * 选出默认模型：
 * - 当前填写值在列表里 → 保持不变
 * - 否则取该服务商前缀匹配的第一个
 * - 再否则保留当前填写值（绝不硬塞列表第一项）
 */
export function pickBestModel(ids, current, provider) {
  const list = Array.isArray(ids) ? ids : []
  const cur = String(current || '').trim()
  if (cur) {
    const exact = list.find(m => m === cur)
    if (exact) return exact
    const ci = list.find(m => m.toLowerCase() === cur.toLowerCase())
    if (ci) return ci
  }
  const hint = PROVIDER_MODEL_HINTS[provider]
  const preferred = hint ? list.filter(id => hint.test(id)) : list
  return preferred[0] || cur || ''
}

export async function chat(cfg, messages, opts = {}) {
  const data = await request(cfg, '/chat/completions', {
    method: 'POST',
    payload: {
      model: cfg.model,
      messages,
      temperature: opts.temperature ?? 0.7,
      stream: false
    },
    timeout: opts.timeout ?? 60000
  })
  const c = data?.choices?.[0]?.message?.content
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => x?.text || '').join('') : ''
  if (!text.trim()) throw new Error('模型没有返回文本内容')
  return text
}

/** 测试连接：返回耗时（毫秒），失败时抛错 */
export async function testConnection(cfg) {
  const t0 = performance.now()
  await chat(cfg, [{ role: 'user', content: '只回复 ok' }], { temperature: 0, timeout: 20000 })
  return Math.round(performance.now() - t0)
}


function parseJSON(text) {
  const s = String(text).replace(/```json/gi, '```').replace(/```/g, '').trim()
  const start = s.indexOf('{')
  const end = s.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('模型返回的不是 JSON')
  return JSON.parse(s.slice(start, end + 1))
}

function normalizeScript(j) {
  const clean = v => String(v ?? '').replace(/^[#\s]+/, '').trim()
  const captions = Array.isArray(j.captions) ? j.captions.map(clean).filter(Boolean).slice(0, 6) : []
  if (!captions.length) throw new Error('模型没有返回字幕')
  return {
    product: clean(j.product).slice(0, 12),
    headline: clean(j.headline).slice(0, 40),
    captions,
    tags: Array.isArray(j.tags) ? j.tags.map(clean).filter(Boolean).slice(0, 3) : [],
    price: j.price != null ? String(j.price).replace(/[^\d.]/g, '').slice(0, 8) : '',
    spec: clean(j.spec).slice(0, 12)
  }
}

/**
 * 让模型写一版分镜文案（助农=带货口吻，文旅=风景/体验口吻）
 * forVideo=true 表示「已经有一条真实生成的视频，现在为它配字幕」：
 * 此时要求文案严格贴合视频画面内容，而不是照搬模板描述。
 * @param {object} cfg 自定义 API 配置
 * @param {{mode:string, prompt:string, image?:string, product?:string, kind?:string, theme?:string, forVideo?:boolean, durationSec?:number}} input
 */
export async function generateScript(cfg, { mode, prompt, image, product, kind = '助农', theme = '', forVideo = false, durationSec = 0, beats = null, commerce = true, narration = false }) {
  // 模板创作：按模板的分镜节拍逐条写字幕，保证内容和模板主题一致（科普就写妙招，不写卖货话术）
  if (Array.isArray(beats) && beats.length) return beatScript(cfg, { prompt, product, kind, theme, beats, commerce, narration })
  const isTour = kind === '文旅'
  const brief = isTour
    ? [
        theme ? `主题：${theme}` : '',
        prompt ? `用户描述：${prompt}` : '',
        mode === 'image' ? '另外上传了一张实景照片，请围绕照片里真实存在的场景写文案，不要虚构画面里没有的地标。' : ''
      ].filter(Boolean).join('\n')
    : [
        // 品类锁定：模型看不到图时最容易把品类写错（香蕉片写苹果），这里明确禁止替换
        product ? `产品：${product}（只能写这个产品，禁止替换成其它农产品）` : '',
        prompt ? `用户描述：${prompt}` : '',
        mode === 'image' && product ? `上传的图片里就是${product}，不要改写成别的品类。` : '',
        mode === 'image' && !product ? '另外上传了一张产品实拍图，请先识别图里的农产品。' : ''
      ].filter(Boolean).join('\n')

  // 为「已生成的视频」配字幕：强调贴合实际画面，不要照抄模板
  const videoLine = forVideo
    ? `【重要】这条视频已经生成完毕（时长约 ${durationSec || 10} 秒）。请为它配字幕：字幕必须贴合视频里实际出现的画面与产品（如果视频里是${product || '某个农产品'}，就只能写${product || '该产品'}），不要写视频里没有出现的东西，也不要照抄模板标题。`
    : ''

  const ask = isTour
    ? `请为这条${mode === 'image' ? '图生视频' : '文生视频'}写文旅短视频文案，输出 JSON：
{"headline":"花字标题，两行，用\\n分隔，每行不超过8个字","captions":["5条字幕，每条不超过12字，重点词用【】括起来"],"tags":["3个话题，不带#号"]}
要求：
- 有画面感和口播感，围绕风景、民俗、美食、体验来写
- 字幕按「开场吸引-场景展示-体验亮点-推荐理由-收尾」5 个节拍
- 每条字幕都是能让人想去的钩子，比如"这地方我能待一整天""【免门票】还没什么人知道"
- 不要出现农产品、价格、小黄车、下单这类带货内容`
    : `请为这条${mode === 'image' ? '图生视频' : '文生视频'}写**抖音助农带货**短视频文案，输出 JSON：
{"product":"识别到的农产品名称，如 香蕉","headline":"花字标题，两行，用\\n分隔，每行不超过8个字","captions":["5条字幕，每条不超过12字，重点词用【】括起来"],"tags":["3个话题，不带#号"],"price":"建议售价，如 19.9","spec":"规格，如 5斤装"}

【最重要的要求】这是**直播带货**，不是纪录片。字幕必须是**卖货话术**，要让人想下单：
- 用直播间的语气：热情、直接、有紧迫感。可用的句式：
  "【现摘现发】不催熟不打蜡"、"这么【大一根】才19.9"、"坏果【包赔】放心拍"、
  "【下单】今天就发货"、"最后【300箱】卖完就没"、"家人们【点小黄车】"
- 必须包含：卖点/品质、价格划算、售后保障、下单引导
- 每条字幕都要有【】高亮词，让人一眼看到关键词
- 坚决避免纪录片式描述，例如"果园风光""采摘过程""自然生长"这类不带购买理由的句子

字幕按这 5 个节拍写：
1. 品质钩子（现摘/新鲜/不打蜡等）
2. 卖点特写（个头/口感/规格）
3. 价格划算（对比/优惠）
4. 售后保障（包赔/包邮）
5. 下单引导（点小黄车/立即拍）`

  const system = isTour
    ? '你是文旅短视频编导，只输出 JSON，不要任何解释或多余文字。'
    : '你是资深抖音助农直播带货编导，擅长写高转化的卖货话术。只输出 JSON，不要任何解释或多余文字。'

  const briefWithVideo = [brief, videoLine].filter(Boolean).join('\n')

  const withImage = [
    { role: 'system', content: system },
    { role: 'user', content: [{ type: 'text', text: `${briefWithVideo}\n\n${ask}` }, { type: 'image_url', image_url: { url: image } }] }
  ]
  const textOnly = [
    { role: 'system', content: system },
    { role: 'user', content: `${briefWithVideo}\n\n${ask}` }
  ]

  let text
  try {
    text = await chat(cfg, image ? withImage : textOnly, { temperature: 0.8, timeout: 90000 })
  } catch (e) {
    if (!image) throw e
    // 有些模型不支持图片输入，退化成纯文本再试一次
    text = await chat(cfg, textOnly, { temperature: 0.8, timeout: 90000 })
  }
  return normalizeScript(parseJSON(text))
}

/** 按模板节拍写文案：条数、顺序、每条意思都跟模板镜头一一对应 */
async function beatScript(cfg, { prompt, product, kind, theme, beats, commerce, narration = false }) {
  const isTour = kind === '文旅'
  const n = beats.length
  const style = commerce
    ? '这是带货模板：语气热情直接，可以有卖点和下单引导，但每条仍要对应下面的镜头意思。'
    : isTour
      ? '这是文旅模板：有画面感和口播感，让人想去；不要出现农产品、价格、小黄车、下单。'
      : '这不是带货视频：严禁出现价格、优惠、包邮、小黄车、下单、直播间等卖货话术，只围绕模板主题本身来写。'
  const ask = [
    `模板：${theme || '(未命名)'}`,
    product ? `主体品类：${product}（只能写这个品类，禁止换成其它农产品）` : '',
    prompt ? `用户补充描述：${prompt}` : '',
    '',
    `请严格按下面 ${n} 个镜头逐条写字幕（第 i 条字幕对应第 i 个镜头，保持原意和顺序，可以润色得更口语、更有吸引力）：`,
    ...beats.map((b, i) => `${i + 1}. 画面：${b.visual || '（同模板）'}；原字幕：${b.caption}`),
    '',
    style,
    // 使用视频模型音频：这些句子交给视频模型念出来并由它自己配字幕，要好念、好认
    narration ? '这些句子会交给视频模型作为口播旁白，并由视频模型直接在画面里显示成字幕：要口语化、好念，每条不超过14字，不要用【】、引号、表情、英文和数字符号。' : '',
    `输出 JSON：{"headline":"花字标题，两行，用\\n分隔，每行不超过8个字，要贴合模板主题","captions":["正好 ${n} 条，${narration ? '每条不超过14字，纯文字口播句，不要【】' : '每条不超过12字，重点词用【】括起来'}"],"tags":["3个话题，不带#号"]}`
  ].filter(x => x !== '').join('\n')
  const system = '你是短视频编导，严格按给定分镜写字幕。只输出 JSON，不要任何解释或多余文字。'
  const text = await chat(cfg, [{ role: 'system', content: system }, { role: 'user', content: ask }], { temperature: 0.7, timeout: 90000 })
  const out = normalizeScript(parseJSON(text))
  // 条数对不上时用模板原字幕补齐/截断，保证逐镜头对应
  const caps = (out.captions || []).slice(0, n)
  for (let i = caps.length; i < n; i++) caps.push(beats[i].caption)
  return { ...out, captions: caps, beats: true }
}

/**
 * 生成完成后的「一致性回归检查」：
 * 让文案模型对照实际产品与已生成字幕，检查字幕内容是否与视频主题一致，
 * 不一致就返回修正后的字幕。失败时返回原字幕（不阻断流程）。
 * @param {object} cfg 文案模型配置
 * @param {{product?:string, kind?:string, headline?:string, captions?:string[], prompt?:string}} input
 */
export async function reviewScript(cfg, { product, kind = '助农', headline = '', captions = [], prompt = '', beats = null, commerce = true }) {
  const list = Array.isArray(captions) ? captions.filter(Boolean) : []
  if (!list.length) return { ok: true, captions: list, changed: false }

  const isTour = kind === '文旅'
  const system = isTour
    ? '你是短视频文案质检员，只输出 JSON，不要任何解释。'
    : commerce ? '你是抖音助农带货文案质检员，只输出 JSON，不要任何解释。' : '你是助农短视频文案质检员，只输出 JSON，不要任何解释。'

  const ask = `请检查下面这条${isTour ? '文旅' : commerce ? '助农带货' : '助农'}视频的字幕，判断是否存在这些问题：
1. 文案提到的产品/场景与视频主题不符（例如视频是${product || '某农产品'}，字幕却在讲别的品类）
2. 出现视频里不可能存在的内容
${Array.isArray(beats) && beats.length
  ? `3. 偏离模板分镜：第 i 条字幕必须对应模板第 i 个镜头的意思（${beats.map((b, i) => `${i + 1}.${b.caption}`).join('；')}）${commerce ? '' : '；不能出现价格、小黄车、下单等卖货话术'}`
  : '3. 话术生硬、不像真实带货口播'}

视频主题：${headline || '(无)'}
产品：${product || '(未指定)'}
用户描述：${prompt || '(无)'}
现有字幕（按顺序）：
${list.map((c, i) => `${i + 1}. ${c}`).join('\n')}

请输出 JSON：
{"ok":true/false,"captions":["修正后的完整字幕数组（条数不变，每条不超过12字，保留【】高亮）"],"issues":["发现的问题，没有则空数组"]}
若原本就没问题，ok 填 true 且 captions 原样返回。`

  try {
    const text = await chat(cfg, [
      { role: 'system', content: system },
      { role: 'user', content: ask }
    ], { temperature: 0.2, timeout: 60000 })
    const j = parseJSON(text)
    const fixed = Array.isArray(j.captions) ? j.captions.map(v => String(v || '').trim()).filter(Boolean) : []
    if (!fixed.length) return { ok: true, captions: list, changed: false }
    const changed = fixed.join('|') !== list.join('|')
    return { ok: j.ok !== false, captions: fixed, issues: Array.isArray(j.issues) ? j.issues : [], changed }
  } catch {
    return { ok: true, captions: list, changed: false }
  }
}

const REPORT_SYSTEM = '你是乡村振兴与农文旅产业分析师，只输出 JSON，不要任何解释。'

function normalizeReport(j) {
  const title = String(j?.title || '').trim().slice(0, 40) || '产业发展分析报告'
  const summary = String(j?.summary || '').trim().slice(0, 220)
  const sections = (Array.isArray(j?.sections) ? j.sections : [])
    .map(s => Array.isArray(s)
      ? [String(s[0] || '').trim(), String(s[1] || '').trim()]
      : [String(s?.title || s?.heading || '').trim(), String(s?.content || s?.body || '').trim()])
    .filter(([h, body]) => h && body)
    .slice(0, 8)
  if (sections.length < 2) throw new Error('模型返回的报告结构不完整')
  return { title, summary, sections }
}

/**
 * 用用户接入的模型生成“行业分析”报告
 * @param {object} cfg 自定义 API 配置
 * @param {{kind?: 'agri'|'tourism', form?: object}} input
 */
export async function generateReport(cfg, { kind = 'agri', form = {} } = {}) {
  const isTourism = kind === 'tourism'
  const brief = isTourism
    ? [
        `目的地：${[form.province, form.city, form.spot].filter(Boolean).join(' · ') || '未填写'}`,
        `关注方向：${(Array.isArray(form.focus) ? form.focus : []).join('、') || '文旅融合'}`
      ].join('\n')
    : [
        `地区：${[form.province, form.city, form.area].filter(Boolean).join(' · ') || '未填写'}`,
        `产业：${form.industry || '未填写'}`,
        `经营规模：${form.scale || '未填写'}`,
        `当前问题：${form.problem || '未填写'}`,
        `发展目标：${form.goal || '未填写'}`
      ].join('\n')

  const ask = `请基于以上信息写一份${isTourism ? '文旅融合发展' : '农业产业发展'}分析报告，输出 JSON：
{"title":"报告标题（包含地区名）","summary":"80字以内的总体判断","sections":[["小标题","120字左右的建议正文"]]}
要求：sections 共 5 条，标题精炼；建议要结合用户填写的地区与产业，可执行、分步骤；不要编造具体统计数字；不要输出 JSON 之外的内容。`

  const text = await chat(cfg, [
    { role: 'system', content: REPORT_SYSTEM },
    { role: 'user', content: `${brief}\n\n${ask}` }
  ], { temperature: 0.6, timeout: 90000 })

  return normalizeReport(parseJSON(text))
}
