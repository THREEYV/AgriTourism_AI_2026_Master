// 视频生成模型的服务商预设
// 重要：这里只提供 Base URL / 协议等「连接信息」，不再内置任何模型名。
// 模型列表一律在填写 API Key 后从网关 /models 实时拉取，
// 避免出现「选了某服务商就凭空多出几个模型」的情况。
// MiniMax 视频分两代接口：
//   - v1 /v1/video_generation：海螺 2.3 / 02、01 系列
//   - v2 /v2/video_generation：H3 系列（4–15 秒，最高 2K）

export const VIDEO_PRESETS = {
  MiniMax: {
    baseUrl: 'https://api.minimaxi.com/v1',
    altBaseUrls: ['https://api.minimax.chat/v1', 'https://api.minimax.io/v1'],
    protocol: 'minimax',
    models: [],
    supportsImage: true,
    note: 'MiniMax：H3 系列走 v2 接口（4–15 秒 / 最高 2K）；海螺 2.3 / 02 走 v1 接口（768P–1080P）'
  },
  火山方舟: {
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    protocol: 'ark',
    models: [],
    supportsImage: true,
    note: '火山方舟 Seedance：模型名也可填控制台里的接入点 ID（ep-xxx）'
  },
  可灵: {
    baseUrl: 'https://api.klingai.com/v1',
    protocol: 'generic',
    models: [],
    supportsImage: true,
    note: '可灵：需先用 AK/SK 换 JWT，建议通过自建网关转发成通用 /videos 协议'
  },
  通义万相: {
    baseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    protocol: 'generic',
    models: [],
    supportsImage: true,
    note: '通义万相：DashScope 异步任务协议，可经由通用 /videos 网关接入'
  },
  Vidu: {
    baseUrl: 'https://api.vidu.cn/ent/v2',
    protocol: 'generic',
    models: [],
    supportsImage: true,
    note: 'Vidu：通用任务协议'
  },
  OpenAI: {
    baseUrl: 'https://api.openai.com/v1',
    protocol: 'generic',
    models: [],
    supportsImage: false,
    note: 'OpenAI 视频：走通用 /videos 协议，不支持图片首帧'
  },
  自定义视频接口: {
    baseUrl: '',
    protocol: 'generic',
    models: [],
    supportsImage: false,
    note: '任意返回 { id } + { status, url } 的视频任务接口'
  }
}

export const VIDEO_PROVIDERS = Object.keys(VIDEO_PRESETS)

export const videoPreset = provider => VIDEO_PRESETS[provider] || null

/** MiniMax 模型属于哪一代接口：'v2'（H3 系列）还是 'v1'（海螺 / 01 系列） */export function minimaxApiVersion(model) {
  return /^minimax-h3/i.test(String(model || '')) ? 'v2' : 'v1'
}

/** 该视频模型是否支持首帧图（图生视频） */
export function videoModelSupportsImage(provider, model) {
  const preset = videoPreset(provider)
  const name = String(model || '')
  if (!preset) return true
  if (preset.protocol === 'minimax') {
    // 纯文生：T2V-01 / T2V-01-Director 不支持首帧；其余 H3 / 海螺 / I2V / S2V 都支持
    return !/^t2v-01/i.test(name)
  }
  if (preset.protocol === 'ark') return !/-t2v-/i.test(name)
  return Boolean(preset.supportsImage)
}

/** 该模型的时长 / 分辨率能力，用于 UI 提示与参数钳制 */
export function videoModelSpec(provider, model) {
  const preset = videoPreset(provider)
  const name = String(model || '')
  if (preset?.protocol === 'minimax') {
    if (minimaxApiVersion(name) === 'v2') {
      if (/h3-max/i.test(name)) return { durations: [5, 6, 8, 10, 15], minSec: 5, maxSec: 15, resolutions: ['480P', '768P'], ratios: 'adaptive|21:9|16:9|4:3|1:1|3:4|9:16' }
      if (/h3-(highspeed|lite)/i.test(name)) return { durations: [4, 5, 6, 8, 10, 15], minSec: 4, maxSec: 15, resolutions: ['480P', '768P'], ratios: 'adaptive|21:9|16:9|4:3|1:1|3:4|9:16' }
      return { durations: [4, 5, 6, 8, 10, 15], minSec: 4, maxSec: 15, resolutions: ['768P', '2K'], ratios: 'adaptive|21:9|16:9|4:3|1:1|3:4|9:16' }
    }
    if (/hailuo/i.test(name)) return { durations: [6, 10], minSec: 6, maxSec: 10, resolutions: ['768P', '1080P'], ratios: '由输入决定（v1 不支持指定比例）' }
    return { durations: [6], minSec: 6, maxSec: 6, resolutions: ['720P'], ratios: '由接口固定（720P 6s）' }
  }
  return { durations: [5, 10], minSec: 5, maxSec: 10, resolutions: [], ratios: '由接口决定' }
}
