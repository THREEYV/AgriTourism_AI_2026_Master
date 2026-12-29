// 配音音色：MiniMax 系统音色 id（t2a_v2 的 voice_id）与 OpenAI 兼容接口的 voice 名
// 聚合网关通常沿用上游的音色名；不在列表里的音色可在模型服务中心手动填写
export const TTS_VOICES = {
  minimax: [
    ['female-shaonv', '少女音'], ['female-yujie', '御姐音'], ['female-chengshu', '成熟女声'],
    ['male-qn-qingse', '青涩青年'], ['male-qn-jingying', '精英青年'], ['male-qn-badao', '霸道青年'],
    ['presenter_male', '男主持'], ['presenter_female', '女主持'], ['audiobook_male_1', '有声书男声']
  ],
  openai: [
    ['alloy', 'alloy（中性）'], ['nova', 'nova（女声）'], ['shimmer', 'shimmer（女声）'],
    ['echo', 'echo（男声）'], ['onyx', 'onyx（低沉男声）'], ['fable', 'fable']
  ]
}
/** 配置对应的协议族：minimax（t2a_v2）或 openai（/audio/speech） */
/** 音色族：MiniMax 的语音模型（speech-*）不管走官方还是聚合网关，音色都用 MiniMax 的 voice_id */
export function ttsFamily(cfg) {
  const p = String(cfg?.protocol || 'auto')
  if (/^speech-|minimax/i.test(`${cfg?.model || ''}`) || /minimax/i.test(`${cfg?.baseUrl || ''} ${cfg?.provider || ''}`)) return 'minimax'
  return p === 'minimax' ? 'minimax' : 'openai'
}
/** 实际请求协议：只用用户在「接口协议」里明确选的；自动时交给主进程按地址判断（官方 MiniMax → t2a_v2，网关 → /audio/speech） */
export const ttsProtocol = cfg => (['minimax', 'openai'].includes(cfg?.protocol) ? cfg.protocol : 'auto')
export const voicesFor = cfg => TTS_VOICES[ttsFamily(cfg)]
