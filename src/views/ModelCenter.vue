<script setup>
const alert = message => toast(message, 'info', 4200)
const confirm = (message) => window.confirm(message)
import { ref, computed, watch } from 'vue'
import { BrainCircuit, ShieldCheck, Plus, Trash2, Pencil, CheckCircle2, CircleAlert, Zap, LoaderCircle, PlugZap, RefreshCw, Video, AudioLines, Copy } from 'lucide-vue-next'
import { useAppStore } from '../stores/app'
import { testConnection, listModels, filterModelsForProvider, pickBestModel, isVideoModel, pickVideoModels, pickTtsModels, isTtsModel } from '../utils/llm'
import { TTS_VOICES, ttsFamily, ttsProtocol } from '../data/ttsVoices'
import { VIDEO_PROVIDERS, videoPreset, videoModelSupportsImage, videoModelSpec } from '../data/videoModels'
import { videoCapability } from '../utils/videoapi'
import { toast as notify } from '../utils/toast'
const store=useAppStore()
const feedback = ref('')
const vModal = {
  mounted(el) { feedback.value = ''; el.showModal() },
  beforeUnmount(el) { el.close() }
}
function toast(message, ...options) {
  if (showForm.value || showVideoForm.value || showTtsForm.value) feedback.value = message
  else notify(message, ...options)
}
const providers=['OpenAI','Anthropic Claude','Google Gemini','DeepSeek','通义千问','豆包','智谱 GLM','Kimi','MiniMax','其他兼容服务']
// 默认模型只是“标识”，真正调用的是上面启用的那条 API 配置
// 分组展示：国内对话 / 视频生成 / 图像生成 / 海外
const modelGroups = [
  { label: '国内 · 对话与多模态', items: ['DeepSeek-V4-Pro', 'DeepSeek-V4-Flash', 'Qwen3-Max', '豆包 Seed 2.0', 'GLM-4.6', 'Kimi K2', '文心一言 5.0', '腾讯混元 T1', 'MiniMax-M2'] },
  { label: '国内 · 视频生成', items: ['可灵 Kling 2.5', '可灵 Kling 2.1', 'MiniMax 海螺 02', '即梦 Seedance 2.0', '通义万相 Wan2.5', 'Vidu Q1'] },
  { label: '国内 · 图像生成', items: ['即梦 Seedream 4.0', '通义 Qwen-Image', '可图 Kolors 2.0', 'MiniMax Image-01'] },
  { label: '海外模型', items: ['GPT-5', 'Claude Sonnet 4.5', 'Gemini 2.5 Pro', 'Sora 2', 'Runway Gen-4'] }
]
const modelOptions = modelGroups.flatMap(g => g.items)
const legacyModel = computed(() => !!store.defaultModel && !modelOptions.includes(store.defaultModel))
const PRESETS={
  'OpenAI':'https://api.openai.com/v1',
  'DeepSeek':'https://api.deepseek.com/v1',
  '通义千问':'https://dashscope.aliyuncs.com/compatible-mode/v1',
  '豆包':'https://ark.cn-beijing.volces.com/api/v3',
  '智谱 GLM':'https://open.bigmodel.cn/api/paas/v4',
  'Kimi':'https://api.moonshot.cn/v1',
  'MiniMax':'https://api.minimax.chat/v1',
  'Anthropic Claude':'https://api.anthropic.com/v1',
  'Google Gemini':'https://generativelanguage.googleapis.com/v1beta/openai'
}
const active = computed(() => store.activeApi)
const activeVideo = computed(() => store.activeVideoApi)
const showForm=ref(false), editing=ref(null), testing=ref(null)
const modelList=ref([]), loadingModels=ref(false), manualModel=ref(false)
const form=ref({provider:'DeepSeek',baseUrl:PRESETS['DeepSeek'],apiKey:'',model:'deepseek-v4-pro',remark:''})
function reset(){form.value={provider:'DeepSeek',baseUrl:PRESETS['DeepSeek'],apiKey:'',model:'deepseek-v4-pro',remark:''};editing.value=null;modelList.value=[];manualModel.value=false;showForm.value=true}
function onProvider(){ form.value.apiKey=''; form.value.model=''; form.value.baseUrl = PRESETS[form.value.provider] || ''; modelList.value=[]; manualModel.value=false }
async function fetchModels(){
  if (!store.preferences.allowModels) return alert('请先在隐私设置中允许模型请求')
  if(!form.value.baseUrl){alert('请先填写 API Base URL');return}
  if(!form.value.apiKey){alert('请先填写 API Key');return}
  loadingModels.value=true
  const current = form.value
  const token = current.apiKey
  const base = current.baseUrl
  const stale = () => !showForm.value || current !== form.value || current.baseUrl !== base || token !== current.apiKey
  try{
    const ids=await listModels({ baseUrl: form.value.baseUrl, apiKey: form.value.apiKey })
    if(stale())return
    if(!ids.length) throw new Error('服务商没有返回任何模型')
    // 只保留属于当前服务商的文本模型：接口可能把别家的模型也一起返回，
    // 直接按字母排序取第一个会选中别家模型（这就是 MiniMax 列表里冒出 DeepSeek 的原因）
    const textIds = ids.filter(id => !isVideoModel(id) && !isTtsModel(id))
    if (!textIds.length) throw Error('未返回文本模型，请检查接口类型')
    const scoped=filterModelsForProvider(textIds, form.value.provider)
    modelList.value=scoped.length ? scoped : textIds
    const picked=pickBestModel(modelList.value, form.value.model, form.value.provider)
    if(picked) form.value.model=picked
    manualModel.value=false
    const hiddenVideo=ids.filter(isVideoModel).length
    toast(`已获取 ${modelList.value.length} 个文本模型${hiddenVideo ? `（另有 ${hiddenVideo} 个视频模型，请在下方「视频生成模型」单独配置）` : ''}`,'success',3200)
  }catch(e){
    if(stale())return
    modelList.value=[]
    manualModel.value=true
    toast(`获取模型失败：${e.message}（可手动填写模型名）`,'info',4800)
  }finally{
    loadingModels.value=false
  }
}
function validateConfig(cfg) {
  for (const k of ['baseUrl','apiKey','model']) cfg[k] = String(cfg[k] || '').trim()
  try {
    const u = new URL(cfg.baseUrl)
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw Error()
  } catch {
    alert('请填写正确的 HTTP 或 HTTPS 接口地址，不要包含账号、密码或查询参数')
    return false
  }
  return true
}
function save(){
  if (!validateConfig(form.value)) return
  if(!form.value.baseUrl||!form.value.apiKey||!form.value.model){alert('请填写 Base URL、API Key 和模型名称');return}
  if(editing.value!==null){ store.apiConfigs[editing.value]={...form.value,status:'未测试'}; }
  else { store.apiConfigs.push({...form.value,status:'未测试',id:Date.now()}); }
  store.saveApis()
  if(!store.activeApi){ const last=store.apiConfigs[store.apiConfigs.length-1]; store.setActiveApi(last.id) }
  showForm.value=false
  toast('API 配置已保存')
}
function edit(i){form.value={...store.apiConfigs[i]};editing.value=i;modelList.value=[];manualModel.value=false;showForm.value=true}
async function test(i){
  if (!store.preferences.allowModels) return alert('请先在隐私设置中允许模型请求')
  const cfg=store.apiConfigs[i]
  testing.value=i; cfg.status='测试中…'; store.saveApis()
  try{
    const ms=await testConnection(cfg)
    cfg.status=`连接成功 · ${ms}ms`; toast(`连接成功，用时 ${ms}ms`)
  }catch(e){
    cfg.status='失败：'+e.message; toast('连接失败：'+e.message,'info',4000)
  }finally{ testing.value=null; store.saveApis() }
}
function del(i){
  if(!confirm('确定删除这条 API 配置吗？')){return}
  const cfg=store.apiConfigs[i]
  if(String(cfg.id)===String(store.activeApiId)) store.setActiveApi('')
  store.apiConfigs.splice(i,1); store.saveApis()
}
function setActive(i){ const cfg=store.apiConfigs[i]; store.setActiveApi(cfg.id); toast(`已启用 ${cfg.provider} · ${cfg.model}`) }
function setDefault(m){store.saveDefaultModel(m)}

// ———— 视频生成模型（与文本模型完全分开的独立配置） ————
const showVideoForm=ref(false), editingVideo=ref(null)
const videoProviders=VIDEO_PROVIDERS
// 视频模型不再有任何内置清单：一律填 Key 后从网关 /models 拉取，
// 避免"选 OpenAI 就自动冒出 sora-2 / sora-2-pro"这类凭空多出来的模型。
const videoModelList=ref([]), loadingVideoModels=ref(false), manualVideoModel=ref(false)
const firstVideoPreset=videoPreset('MiniMax')
const videoForm=ref({
  provider:'MiniMax',
  baseUrl:firstVideoPreset.baseUrl,
  apiKey:'',
  model:'',
  protocol:'auto',
  remark:''
})
function resetVideo(){
  const preset=videoPreset('MiniMax')
  videoForm.value={provider:'MiniMax',baseUrl:preset.baseUrl,apiKey:'',model:'',protocol:'auto',remark:''}
  editingVideo.value=null
  videoModelList.value=[]
  manualVideoModel.value=false
  showVideoForm.value=true
}
function onVideoProvider(){
  videoForm.value.apiKey=''
  const preset=videoPreset(videoForm.value.provider)
  videoForm.value.baseUrl=preset?.baseUrl || ''
  // 切服务商时清空已选模型：不预填任何模型名，等用户拉取
  videoForm.value.model=''
  videoForm.value.protocol=preset?.protocol==='ark'?'ark':(preset?.protocol==='minimax'?'auto':'videos')
  videoModelList.value=[]
  manualVideoModel.value=false
  toast(preset?.note || '填写 Base URL 与 API Key 后点「获取视频模型」', 'info', 3600)
}
async function fetchVideoModels(){
  if (!store.preferences.allowModels) return alert('请先在隐私设置中允许模型请求')
  if(!videoForm.value.baseUrl || !videoForm.value.apiKey){
    toast('请先填写 Base URL 和 API Key，模型列表需从网关实时获取','info',4200)
    return
  }
  loadingVideoModels.value=true
  const current = videoForm.value
  const token = current.apiKey
  const base = current.baseUrl
  const stale = () => !showVideoForm.value || current !== videoForm.value || current.baseUrl !== base || token !== current.apiKey
  try{
    // 完全以网关返回为准：拉全量模型 → 只筛出视频类（排除语言/语音/向量模型）
    const ids=await listModels({ baseUrl: videoForm.value.baseUrl, apiKey: videoForm.value.apiKey })
    if(stale())return
    if(!ids.length) throw new Error('网关未返回任何模型')
    const fromApi=pickVideoModels(ids)
    if(!fromApi.length) throw new Error(`网关返回 ${ids.length} 个模型，但未识别到视频模型`)
    videoModelList.value=fromApi
    if(!fromApi.includes(videoForm.value.model)) videoForm.value.model=fromApi[0]
    manualVideoModel.value=false
    toast(`已获取 ${fromApi.length} 个视频模型（网关共 ${ids.length} 个）`,'success',3600)
  }catch(e){
    if(stale())return
    videoModelList.value=[]
    manualVideoModel.value=true
    toast(`获取失败：${e.message}；请在模型名处手动输入`,'info',4600)
  }finally{
    loadingVideoModels.value=false
  }
}
function saveVideo(){
  if (!validateConfig(videoForm.value)) return
  if(!videoForm.value.baseUrl||!videoForm.value.apiKey||!videoForm.value.model){alert('请填写 Base URL、API Key 和视频模型名称');return}
  if(editingVideo.value!==null){ store.videoApiConfigs[editingVideo.value]={...videoForm.value,status:'未测试'}; }
  else { store.videoApiConfigs.push({...videoForm.value,status:'未测试',id:Date.now()+1}); }
  store.saveVideoApis()
  if(!store.activeVideoApi){ const last=store.videoApiConfigs[store.videoApiConfigs.length-1]; store.setActiveVideoApi(last.id) }
  showVideoForm.value=false
  toast('视频模型配置已保存')
}
function editVideo(i){
  const cfg=store.videoApiConfigs[i]
  videoForm.value={...cfg}
  editingVideo.value=i
  const preset=videoPreset(cfg.provider)
  videoModelList.value=[...(preset?.models || [])]
  manualVideoModel.value=!videoModelList.value.includes(cfg.model)
  showVideoForm.value=true
}
function testVideo(i){
  if (!store.preferences.allowModels) return alert('请先在隐私设置中允许模型请求')
  const cfg=store.videoApiConfigs[i]
  const cap=videoCapability(cfg)
  if(!cap.supported){
    cfg.status='失败：该模型不是视频生成模型'
    toast('该模型不是视频生成模型，请核对模型名（如 MiniMax-H3 / MiniMax-Hailuo-2.3）','info',4600)
  }else{
    const spec=videoModelSpec(cfg.provider, cfg.model)
    cfg.status=`配置完整 · ${cap.label} · ${spec.minSec}–${spec.maxSec} 秒${cap.supportsImage ? ' · 支持图生视频' : ' · 仅文生视频'}`
    toast(`视频配置完整：${cap.label}（${spec.minSec}–${spec.maxSec} 秒；真实生成时校验额度与权限）`,'success',4200)
  }
  store.saveVideoApis()
}
function delVideo(i){
  if(!confirm('确定删除这条视频模型配置吗？')){return}
  const cfg=store.videoApiConfigs[i]
  if(String(cfg.id)===String(store.activeVideoApiId)) store.setActiveVideoApi('')
  store.videoApiConfigs.splice(i,1); store.saveVideoApis()
}
function setActiveVideo(i){
  const cfg=store.videoApiConfigs[i]
  store.setActiveVideoApi(cfg.id)
  toast(`已启用视频模型 ${cfg.provider} · ${cfg.model}`)
}
const videoFormSupportsImage=computed(()=>videoModelSupportsImage(videoForm.value.provider, videoForm.value.model))
const videoFormSpec=computed(()=>videoModelSpec(videoForm.value.provider, videoForm.value.model))

// ———— 语音合成模型（配音用，与文本 / 视频模型分开配置） ————
// 和视频模型一样：填地址与 Key 后从网关拉全量模型，只筛出语音合成类（排除语音识别、对话、视频模型）
const activeTts = computed(() => store.activeTtsApi)
const TTS_PROVIDERS = ['MiniMax', 'OpenAI', '其他兼容服务']
const TTS_PRESETS = { MiniMax: 'https://api.minimaxi.com/v1', OpenAI: 'https://api.openai.com/v1' }
const showTtsForm=ref(false), editingTts=ref(null), testingTts=ref(null)
const ttsModelList=ref([]), loadingTtsModels=ref(false), manualTtsModel=ref(false)
const blankTts=()=>({provider:'MiniMax',baseUrl:TTS_PRESETS.MiniMax,apiKey:'',model:'',protocol:'auto',voice:'female-shaonv',remark:''})
const ttsForm=ref(blankTts())
const ttsVoiceList=computed(()=>TTS_VOICES[ttsFamily(ttsForm.value)])
const customVoice=ref(false)
function resetTts(){ ttsForm.value=blankTts(); editingTts.value=null; ttsModelList.value=[]; manualTtsModel.value=false; customVoice.value=false; showTtsForm.value=true }
function onTtsProvider(){
  ttsForm.value.apiKey=''
  ttsForm.value.baseUrl=TTS_PRESETS[ttsForm.value.provider] || ''
  ttsForm.value.model=''; ttsModelList.value=[]; manualTtsModel.value=false
  const list=TTS_VOICES[ttsFamily(ttsForm.value)]
  if(!list.some(v=>v[0]===ttsForm.value.voice)) ttsForm.value.voice=list[0][0]
}
// 很多账号的视频和语音是同一个 Key：一键沿用当前视频模型的地址与 Key
function copyFromVideo(){
  const v=store.activeVideoApi || store.videoApiConfigs[0]
  if(!v){ toast('还没有视频模型配置可沿用','info'); return }
  ttsForm.value.baseUrl=v.baseUrl; ttsForm.value.apiKey=v.apiKey
  if(/minimax/i.test(v.provider||'') || /minimax/i.test(v.baseUrl||'')) ttsForm.value.provider='MiniMax'
  toast('已沿用视频模型的 Base URL 与 API Key，点「获取语音模型」选择模型','success',3200)
}
async function fetchTtsModels(){
  if (!store.preferences.allowModels) return alert('请先在隐私设置中允许模型请求')
  if(!ttsForm.value.baseUrl || !ttsForm.value.apiKey){ toast('请先填写 Base URL 和 API Key','info',3600); return }
  loadingTtsModels.value=true
  const current = ttsForm.value
  const token = current.apiKey
  const base = current.baseUrl
  const stale = () => !showTtsForm.value || current !== ttsForm.value || current.baseUrl !== base || token !== current.apiKey
  try{
    const ids=await listModels({ baseUrl: ttsForm.value.baseUrl, apiKey: ttsForm.value.apiKey })
    if(stale())return
    if(!ids.length) throw new Error('网关未返回任何模型')
    const list=pickTtsModels(ids)
    if(!list.length) throw new Error(`网关返回 ${ids.length} 个模型，但没有识别到语音合成模型`)
    ttsModelList.value=list
    if(!list.includes(ttsForm.value.model)) ttsForm.value.model=list[0]
    manualTtsModel.value=false
    toast(`已获取 ${list.length} 个语音合成模型（网关共 ${ids.length} 个）`,'success',3600)
  }catch(e){
    if(stale())return
    ttsModelList.value=[]; manualTtsModel.value=true
    toast(`获取失败：${e.message}；可手动填写模型名（如 speech-02-hd）`,'info',4800)
  }finally{ loadingTtsModels.value=false }
}
function saveTts(){
  if (!validateConfig(ttsForm.value)) return
  const f=ttsForm.value
  if(!f.baseUrl||!f.apiKey||!f.model){alert('请填写 Base URL、API Key 和语音模型名称');return}
  if(!f.voice){alert('请选择或填写音色');return}
  if(editingTts.value!==null){ store.ttsApiConfigs[editingTts.value]={...f,status:'未测试'} }
  else { store.ttsApiConfigs.push({...f,status:'未测试',id:Date.now()+2}) }
  store.saveTtsApis()
  if(!store.activeTtsApi){ const last=store.ttsApiConfigs[store.ttsApiConfigs.length-1]; store.setActiveTtsApi(last.id) }
  showTtsForm.value=false
  toast('语音模型配置已保存')
}
function editTts(i){
  const cfg=store.ttsApiConfigs[i]
  ttsForm.value={...blankTts(),...cfg}; editingTts.value=i
  ttsModelList.value=[]; manualTtsModel.value=true
  customVoice.value=!TTS_VOICES[ttsFamily(cfg)].some(v=>v[0]===cfg.voice)
  showTtsForm.value=true
}
let testAudio=null
async function testTts(i){
  if (!store.preferences.allowModels) return alert('请先在隐私设置中允许模型请求')
  const cfg=store.ttsApiConfigs[i]
  if(!window.desktop?.testTts){
    // 网页版没有主进程，只校验配置是否完整
    cfg.status = isTtsModel(cfg.model) ? '配置完整（试听需在桌面版中进行）' : '模型名看起来不是语音合成模型，请核对'
    store.saveTtsApis(); toast(cfg.status,'info',4200); return
  }
  testingTts.value=i; cfg.status='测试中…'; store.saveTtsApis()
  try{
    const r=await window.desktop.testTts({ base: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model, voice: cfg.voice, protocol: ttsProtocol(cfg) })
    cfg.status=`连接成功 · 试听 ${r.sec.toFixed(1)} 秒`
    try{ testAudio?.pause(); testAudio=new Audio(`data:audio/mpeg;base64,${r.audio}`); testAudio.play() }catch{}
    toast('语音合成成功，正在播放试听','success',3600)
  }catch(e){
    const msg=String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'')
    cfg.status='失败：'+msg; toast('语音合成失败：'+msg,'info',5200)
  }finally{ testingTts.value=null; store.saveTtsApis() }
}
function delTts(i){
  if(!confirm('确定删除这条语音模型配置吗？')){return}
  const cfg=store.ttsApiConfigs[i]
  if(String(cfg.id)===String(store.activeTtsApiId)) store.setActiveTtsApi('')
  store.ttsApiConfigs.splice(i,1); store.saveTtsApis()
}
function setActiveTts(i){ const cfg=store.ttsApiConfigs[i]; store.setActiveTtsApi(cfg.id); toast(`已启用语音模型 ${cfg.provider} · ${cfg.model}`) }
const voiceName=cfg=>(TTS_VOICES[ttsFamily(cfg)].find(v=>v[0]===cfg.voice)||[cfg.voice,cfg.voice])[1]
watch(showForm, open => { if (!open) form.value.apiKey = '' })
watch(showVideoForm, open => { if (!open) videoForm.value.apiKey = '' })
watch(showTtsForm, open => { if (!open) ttsForm.value.apiKey = '' })
</script>
<template>
  <div>
    <div class="page-heading"><div><span class="kicker">MODEL HUB</span><h1>AI 模型服务中心</h1><p>选择官方聚合服务，或接入你自己的模型 API。</p></div><div class="heading-art blue-art"><BrainCircuit :size="58"/></div></div>
    <div class="model-hero"><div><span class="kicker">ONE HUB · MULTIPLE MODELS</span><h2>让 AI 能力<br>触手可及</h2><p>统一管理模型选择与接入配置。</p></div><div class="model-orb"><BrainCircuit :size="56"/></div></div>
    <div class="section-title"><div><h2>选择接入方式</h2><p>两种方式，满足不同使用习惯</p></div></div>
    <div class="model-choice-grid">
      <div class="model-choice official"><div class="choice-icon"><Zap :size="23"/></div><span class="pill light-pill">推荐体验</span><h3>官方 AI 聚合服务</h3><p>无需自行配置 API Key，由平台统一提供模型调用与额度管理。</p><ul><li>多模型统一入口</li><li>套餐额度与用量统计</li><li>适合开箱即用的用户</li></ul><button class="btn btn-light" @click="alert('订阅流程为原型展示，暂不支持真实支付')">查看订阅套餐</button></div>
      <div class="model-choice custom"><div class="choice-icon"><BrainCircuit :size="23"/></div><span class="pill">灵活接入</span><h3>用户自定义 API</h3><p>配置第三方模型服务商，按自己的 API 账户使用模型。</p><ul><li>支持多服务商配置</li><li>自定义 Base URL 与模型</li><li>真实调用与连接测试</li></ul><button class="btn btn-primary" @click="reset"><Plus :size="17"/>添加 API 配置</button></div>
    </div>
    <div class="panel model-config"><div class="panel-heading"><div><h2>我的模型配置</h2><p>当前启用：<b>{{ active ? `${active.provider} · ${active.model}` : '未启用（生成时使用本地演示）' }}</b></p></div><span class="pill">{{store.apiConfigs.length}} 条自定义配置</span></div>
      <div class="default-model"><label>默认模型<select :value="store.defaultModel" @change="setDefault($event.target.value)"><option v-if="legacyModel" :value="store.defaultModel">{{ store.defaultModel }}（旧）</option><optgroup v-for="g in modelGroups" :key="g.label" :label="g.label"><option v-for="m in g.items" :key="m" :value="m">{{ m }}</option></optgroup></select></label><span class="muted">仅作原型里的模型标识；文本模型走对话接口，视频模型请在下方单独配置</span></div>
      <div v-if="store.apiConfigs.length" class="api-list">
        <div v-for="(a,i) in store.apiConfigs" :key="a.id" class="api-row" :class="{ active: String(a.id) === String(store.activeApiId) }">
          <div class="api-avatar">{{a.provider.slice(0,1)}}</div>
          <div class="api-meta"><b>{{a.provider}} · {{a.model}}</b><small>{{a.baseUrl}}</small><small class="api-status"><CheckCircle2 v-if="a.status?.includes('成功')"/><CircleAlert v-else/> {{a.status||'尚未测试'}}</small></div>
          <button class="icon-btn" :disabled="testing===i" :title="'测试连接'" @click="test(i)"><LoaderCircle v-if="testing===i" :size="16" class="spin"/><CheckCircle2 v-else :size="16"/></button>
          <button class="icon-btn" :class="{ on: String(a.id) === String(store.activeApiId) }" :title="String(a.id) === String(store.activeApiId) ? '已启用' : '启用这条配置'" @click="setActive(i)"><PlugZap :size="16"/></button>
          <button class="icon-btn" @click="edit(i)" title="编辑"><Pencil :size="16"/></button>
          <button class="icon-btn danger" @click="del(i)" title="删除"><Trash2 :size="16"/></button>
        </div>
      </div>
      <div v-else class="empty-state">暂未添加自定义 API 配置，点击上方按钮开始添加。</div>
      <Teleport to="body">
      <dialog v-if="showForm" v-modal class="api-form" @cancel.prevent="showForm=false">
        <p v-if="feedback" class="feedback" role="status">{{feedback}}</p>
        <div class="panel-heading"><div><h3>{{editing!==null?'编辑 API 配置':'添加 API 配置'}}</h3><p>填写模型服务商提供的连接信息，保存后可点“测试连接”验证</p></div><button class="text-btn" @click="showForm=false">关闭</button></div>
        <div class="form-grid">
          <label>服务商<select v-model="form.provider" @change="onProvider"><option v-for="p in providers" :key="p">{{p}}</option></select></label>
          <label class="full">模型名称（文本 / 对话）<div class="model-pick"><select v-if="modelList.length && !manualModel" v-model="form.model"><option v-for="m in modelList" :key="m" :value="m">{{m}}</option><option v-if="!modelList.includes(form.model)" :value="form.model">{{form.model}}（当前填写）</option></select><input v-else v-model="form.model" maxlength="80" placeholder="例如：deepseek-v4-pro"><button type="button" class="btn btn-secondary pick-btn" :disabled="loadingModels" @click="fetchModels"><LoaderCircle v-if="loadingModels" :size="14" class="spin"/><RefreshCw v-else :size="14"/>{{modelList.length ? '刷新' : '获取模型'}}</button></div><small class="model-hint"><template v-if="modelList.length && !manualModel">共 {{modelList.length}} 个文本模型，已按当前服务商筛选 · <button type="button" class="text-btn" @click="manualModel=true">手动输入</button></template><template v-else-if="modelList.length">已切到手动输入 · <button type="button" class="text-btn" @click="manualModel=false">改用列表选择</button></template><template v-else>点「获取模型」拉取该服务商的文本模型（视频模型不会出现在这里）</template></small></label>
          <label class="full">API Base URL<input v-model="form.baseUrl" maxlength="300" placeholder="https://api.example.com/v1"></label>
          <label class="full">API Key<input v-model="form.apiKey" type="password" maxlength="200" placeholder="输入你的 API Key"></label>
          <label class="full">备注<input v-model="form.remark" maxlength="40" placeholder="可选"></label>
        </div>
        <small class="model-hint">长度限制：模型名称 80、Base URL 300、API Key 200、备注 40 字符，超出不会保存。</small>
        <div class="form-actions"><button class="btn btn-secondary" @click="showForm=false">取消</button><button class="btn btn-primary" @click="save">保存配置</button></div>
      </dialog>
      </Teleport>
    </div>

    <div class="panel model-config video-config">
      <div class="panel-heading">
        <div><h2><Video :size="18" style="vertical-align:-3px;margin-right:6px"/>视频生成模型</h2><p>独立于文本模型：<b>{{ activeVideo ? `${activeVideo.provider} · ${activeVideo.model}` : '未单独配置（成片使用本地合成）' }}</b></p></div>
        <span class="pill">{{store.videoApiConfigs.length}} 条视频配置</span>
      </div>
      <div v-if="store.videoApiConfigs.length" class="api-list">
        <div v-for="(a,i) in store.videoApiConfigs" :key="a.id" class="api-row" :class="{ active: String(a.id) === String(store.activeVideoApiId) }">
          <div class="api-avatar video-avatar">{{a.provider.slice(0,1)}}</div>
          <div class="api-meta"><b>{{a.provider}} · {{a.model}}</b><small>{{a.baseUrl}}</small><small class="api-status"><CheckCircle2 v-if="a.status?.includes('完整')"/><CircleAlert v-else/> {{a.status||'尚未测试'}}</small></div>
          <button class="icon-btn" :title="'校验配置'" @click="testVideo(i)"><CheckCircle2 :size="16"/></button>
          <button class="icon-btn" :class="{ on: String(a.id) === String(store.activeVideoApiId) }" :title="String(a.id) === String(store.activeVideoApiId) ? '已启用' : '启用这条视频配置'" @click="setActiveVideo(i)"><PlugZap :size="16"/></button>
          <button class="icon-btn" @click="editVideo(i)" title="编辑"><Pencil :size="16"/></button>
          <button class="icon-btn danger" @click="delVideo(i)" title="删除"><Trash2 :size="16"/></button>
        </div>
      </div>
      <div v-else class="empty-state">还没有视频生成模型配置。MiniMax 等厂商的视频模型需要在这里单独接入。</div>
      <button class="btn btn-primary video-add-btn" @click="resetVideo"><Plus :size="17"/>添加视频模型配置</button>
      <Teleport to="body">
      <dialog v-if="showVideoForm" v-modal class="api-form" @cancel.prevent="showVideoForm=false">
        <p v-if="feedback" class="feedback" role="status">{{feedback}}</p>
        <div class="panel-heading"><div><h3>{{editingVideo!==null?'编辑视频模型配置':'添加视频模型配置'}}</h3><p>视频模型走独立的任务接口，与文本对话模型互不影响</p></div><button class="text-btn" @click="showVideoForm=false">关闭</button></div>
        <div class="form-grid">
          <label>视频服务商<select v-model="videoForm.provider" @change="onVideoProvider"><option v-for="p in videoProviders" :key="p">{{p}}</option></select></label>
          <label class="full">视频模型<div class="model-pick"><select v-if="videoModelList.length && !manualVideoModel" v-model="videoForm.model"><option v-for="m in videoModelList" :key="m" :value="m">{{m}}</option><option v-if="!videoModelList.includes(videoForm.model)" :value="videoForm.model">{{videoForm.model}}（当前填写）</option></select><input v-else v-model="videoForm.model" maxlength="80" placeholder="填写上方 Base URL 与 API Key 后点右侧按钮获取"><button type="button" class="btn btn-secondary pick-btn" :disabled="loadingVideoModels" @click="fetchVideoModels"><LoaderCircle v-if="loadingVideoModels" :size="14" class="spin"/><RefreshCw v-else :size="14"/>{{videoModelList.length ? '刷新模型' : '获取视频模型'}}</button></div><small class="model-hint"><template v-if="videoModelList.length">已从网关获取 {{videoModelList.length}} 个视频模型</template><template v-else>模型列表不内置，必须填写 Base URL 与 API Key 后从网关实时获取</template> · {{videoFormSupportsImage ? '支持图生视频' : '仅文生视频'}} · 时长 {{videoFormSpec.minSec}}–{{videoFormSpec.maxSec}} 秒 · <button type="button" class="text-btn" @click="manualVideoModel=!manualVideoModel">{{manualVideoModel ? '改用清单选择' : '手动输入'}}</button></small></label>
          <label class="full">接口协议
            <select v-model="videoForm.protocol">
              <option value="auto">自动识别（按 Base URL 判断）</option>
              <option value="videos">OpenAI 兼容 /videos（多数聚合网关）</option>
              <option value="ark">火山方舟原生 /api/v3/contents/generations/tasks</option>
              <option value="minimax-v1">MiniMax v1 /video_generation（海螺）</option>
              <option value="minimax-v2">MiniMax v2 /video_generation（H3）</option>
            </select>
            <small class="model-hint">聚合网关（如 token01.net）的路径各不相同；报 404 时按网关文档在这里指定具体协议</small>
          </label>
          <label class="full">API Base URL<input v-model="videoForm.baseUrl" maxlength="300" placeholder="https://api.minimaxi.com/v1"></label>
          <label class="full">API Key<input v-model="videoForm.apiKey" type="password" maxlength="200" placeholder="输入视频服务的 API Key"></label>
          <label class="full">备注<input v-model="videoForm.remark" maxlength="40" placeholder="可选"></label>
        </div>
        <div class="form-actions"><button class="btn btn-secondary" @click="showVideoForm=false">取消</button><button class="btn btn-primary" @click="saveVideo">保存视频配置</button></div>
      </dialog>
      </Teleport>
    </div>
    <div class="panel model-config video-config">
      <div class="panel-heading">
        <div><h2><AudioLines :size="18" style="vertical-align:-3px;margin-right:6px"/>语音合成模型</h2><p>配音用，独立于文本与视频模型：<b>{{ activeTts ? `${activeTts.provider} · ${activeTts.model} · ${voiceName(activeTts)}` : '未配置（生成视频时不能选「按字幕配音」）' }}</b></p></div>
        <span class="pill">{{store.ttsApiConfigs.length}} 条语音配置</span>
      </div>
      <div v-if="store.ttsApiConfigs.length" class="api-list">
        <div v-for="(a,i) in store.ttsApiConfigs" :key="a.id" class="api-row" :class="{ active: String(a.id) === String(store.activeTtsApiId) }">
          <div class="api-avatar video-avatar">{{a.provider.slice(0,1)}}</div>
          <div class="api-meta"><b>{{a.provider}} · {{a.model}} · {{voiceName(a)}}</b><small>{{a.baseUrl}}</small><small class="api-status"><CheckCircle2 v-if="a.status?.includes('成功') || a.status?.includes('完整')"/><CircleAlert v-else/> {{a.status||'尚未测试'}}</small></div>
          <button class="icon-btn" :disabled="testingTts===i" :title="'试听测试'" @click="testTts(i)"><LoaderCircle v-if="testingTts===i" :size="16" class="spin"/><CheckCircle2 v-else :size="16"/></button>
          <button class="icon-btn" :class="{ on: String(a.id) === String(store.activeTtsApiId) }" :title="String(a.id) === String(store.activeTtsApiId) ? '已启用' : '启用这条语音配置'" @click="setActiveTts(i)"><PlugZap :size="16"/></button>
          <button class="icon-btn" @click="editTts(i)" title="编辑"><Pencil :size="16"/></button>
          <button class="icon-btn danger" @click="delTts(i)" title="删除"><Trash2 :size="16"/></button>
        </div>
      </div>
      <div v-else class="empty-state">还没有语音合成模型配置。需要给视频配音时，在这里接入 MiniMax 等服务商的语音模型。</div>
      <button class="btn btn-primary video-add-btn" @click="resetTts"><Plus :size="17"/>添加语音模型配置</button>
      <Teleport to="body">
      <dialog v-if="showTtsForm" v-modal class="api-form" @cancel.prevent="showTtsForm=false">
        <p v-if="feedback" class="feedback" role="status">{{feedback}}</p>
        <div class="panel-heading"><div><h3>{{editingTts!==null?'编辑语音模型配置':'添加语音模型配置'}}</h3><p>配音按字幕逐句合成；视频模型始终无声生成，不会出现第二套字幕</p></div><button class="text-btn" @click="showTtsForm=false">关闭</button></div>
        <div class="form-grid">
          <label>语音服务商<select v-model="ttsForm.provider" @change="onTtsProvider"><option v-for="p in TTS_PROVIDERS" :key="p">{{p}}</option></select></label>
          <label class="full">API Base URL<div class="model-pick"><input v-model="ttsForm.baseUrl" maxlength="300" placeholder="https://api.minimaxi.com/v1"><button type="button" class="btn btn-secondary pick-btn" @click="copyFromVideo"><Copy :size="14"/>沿用视频模型的地址和 Key</button></div></label>
          <label class="full">API Key<input v-model="ttsForm.apiKey" type="password" maxlength="200" placeholder="输入语音服务的 API Key"></label>
          <label class="full">语音模型<div class="model-pick"><select v-if="ttsModelList.length && !manualTtsModel" v-model="ttsForm.model"><option v-for="m in ttsModelList" :key="m" :value="m">{{m}}</option><option v-if="ttsForm.model && !ttsModelList.includes(ttsForm.model)" :value="ttsForm.model">{{ttsForm.model}}（当前填写）</option></select><input v-else v-model="ttsForm.model" maxlength="80" placeholder="点右侧按钮从网关获取，或手动填写如 speech-02-hd"><button type="button" class="btn btn-secondary pick-btn" :disabled="loadingTtsModels" @click="fetchTtsModels"><LoaderCircle v-if="loadingTtsModels" :size="14" class="spin"/><RefreshCw v-else :size="14"/>{{ttsModelList.length ? '刷新模型' : '获取语音模型'}}</button></div><small class="model-hint"><template v-if="ttsModelList.length">已从网关筛出 {{ttsModelList.length}} 个语音合成模型（已排除对话、视频、语音识别模型）</template><template v-else>模型列表从网关实时获取，只保留语音合成类模型</template> · <button type="button" class="text-btn" @click="manualTtsModel=!manualTtsModel">{{manualTtsModel ? '改用列表选择' : '手动输入'}}</button></small></label>
          <label class="full">接口协议
            <select v-model="ttsForm.protocol">
              <option value="auto">自动识别（MiniMax 官方地址走 t2a_v2，聚合网关走 /audio/speech）</option>
              <option value="minimax">MiniMax /v1/t2a_v2</option>
              <option value="openai">OpenAI 兼容 /audio/speech（多数聚合网关）</option>
            </select>
          </label>
          <label class="full">默认音色<div class="model-pick"><select v-if="!customVoice" v-model="ttsForm.voice"><option v-for="v in ttsVoiceList" :key="v[0]" :value="v[0]">{{v[1]}}（{{v[0]}}）</option></select><input v-else v-model="ttsForm.voice" maxlength="60" placeholder="填写音色 ID"><button type="button" class="btn btn-secondary pick-btn" @click="customVoice=!customVoice">{{customVoice ? '从列表选择' : '自定义音色 ID'}}</button></div><small class="model-hint">生成视频时可以临时换音色；保存后点列表里的 ✓ 可直接试听</small></label>
          <label class="full">备注<input v-model="ttsForm.remark" maxlength="40" placeholder="可选"></label>
        </div>
        <div class="form-actions"><button class="btn btn-secondary" @click="showTtsForm=false">取消</button><button class="btn btn-primary" @click="saveTts">保存语音配置</button></div>
      </dialog>
      </Teleport>
    </div>
    <div class="security-note"><ShieldCheck :size="20"/><div><b>安全与跨域提示</b><p>API Key 仅保存在浏览器 LocalStorage，请勿在公用设备填写真实密钥；正式版本应由后端代理并加密存储。若服务商不支持浏览器跨域，先运行 <code>npm run proxy</code> 再测试，前端会自动经本机代理转发。</p></div></div>
  </div>
</template>

<style scoped>
dialog.api-form { margin:auto; width:min(760px,94vw); max-height:86dvh; overflow:auto; padding:24px; border:0; border-radius:18px; color:inherit; background:white }
dialog.api-form::backdrop { background:rgb(17 43 31 / 45%) }
.feedback { background:#eaf5ed; color:#20553c; padding:10px; border-radius:10px; overflow-wrap:anywhere }
@media(max-width:600px){dialog.api-form{padding:14px}dialog.api-form .form-grid{grid-template-columns:1fr}}

.api-row.active{background:#f0f8f1;border-radius:10px}
.api-row .icon-btn.on{background:#246b4a;color:#fff}
.spin{animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.model-pick{display:flex;align-items:center;gap:8px}
.model-pick select,.model-pick input{flex:1;min-width:0}
.pick-btn{white-space:nowrap;padding:9px 12px;font-size:11px}
.model-hint{display:block;margin-top:6px;font-weight:400;color:#94a097;font-size:10px}
.model-hint .text-btn{font-size:10px;color:#3c7650;padding:0}
.video-config{margin-top:18px}
.video-avatar{background:#e7f0ea;color:#246b4a}
.video-add-btn{margin-top:12px}
</style>
