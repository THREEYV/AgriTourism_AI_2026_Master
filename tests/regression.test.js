import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '../src/stores/app.js'
import { generateRealVideo, videoCapability } from '../src/utils/videoapi.js'

const cfg = { baseUrl: 'https://example.invalid', apiKey: 'mock', model: 'MiniMax-Hailuo-02' }
const clip = { prompt: '果园', duration: '10 秒', image: 'data:image/jpeg;base64,AA==' }
function responses(t, ...items) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, body: options.body && JSON.parse(options.body) })
    assert.ok(items.length, '意外的额外请求')
    return Response.json(items.shift())
  })
  return calls
}

test('MiniMax 成功后按文件 ID 取回下载地址', async t => {
  const calls = responses(t, {task_id: 1}, {status: 'Success', file_id: 'a/b'}, {file:{download_url:'clip'}})
  assert.equal(await generateRealVideo(cfg, clip), 'clip')
  assert.match(calls[2].url, /retrieve.*a%2Fb/)
  assert.equal(calls[0].body.duration, 10)
  assert.equal(calls[0].body.first_frame_image, clip.image)
})

test('完成但缺失文件时及时结束', async t => {
  responses(t, {task_id: 1}, {status:'Success'})
  await assert.rejects(generateRealVideo(cfg, clip), /文件 ID/)
})

test('兼容接口接收参考图和时长', async t => {
  const calls = responses(t, {id: 1}, {status:'completed', url:'clip'})
  await generateRealVideo({...cfg, model:'video-1'}, {...clip,duration:'8 秒'})
  assert.equal(calls[0].body.input_reference, clip.image)
  assert.equal(calls[0].body.seconds, '8')
})

test('不支持的时长在发起请求前拒绝，文本模型不启用视频', async t => {
  const calls = responses(t)
  await assert.rejects(generateRealVideo(cfg, {...clip, duration:'30 秒'}), /时长/)
  assert.equal(calls.length, 0)
  assert.equal(videoCapability({...cfg, baseUrl:'https://api.minimax.chat', model:'MiniMax-M2'}).supported,false)
})

test('方舟传递参考图和实际时长', async t => {
  const calls = responses(t, {id: 1}, {status:'succeeded',content:{video_url:'clip'}})
  assert.equal(await generateRealVideo({...cfg, model:'seedance'},clip),'clip')
  assert.match(calls[0].body.content[0].text,/--duration 10/)
  assert.equal(calls[0].body.content[1].image_url.url,clip.image)
})

for (const proxy of [false,true]) test('停止等待会中断' + (proxy?'代理':'直连') + '请求', async t => {
  const ctrl = new AbortController()
  let count = 0
  t.mock.method(globalThis, 'fetch', async (_, {signal}) => {
    if (++count === 1 && proxy) throw new TypeError('network')
    ctrl.abort()
    signal.throwIfAborted()
    throw Error('请求未中止')
  })
  await assert.rejects(generateRealVideo(cfg,clip,{signal:ctrl.signal}),{name:'AbortError'})
  assert.equal(count,proxy?2:1)
})

test('访客和账号相互隔离，清空后刷新不恢复数据，旧共享键保持原样', async t => {
  const data = new Map([['zn_apis','[{"id":"legacy"}]']])
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>data.get(k), setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k)
  }})
  const phones = {A:'13800000001',B:'13800000002'}
  const access = async (mode,name) => {
    if (s.user) s.logout()
    const password = 'test-access-123'
    assert.equal(await s.authenticate(mode,{phone:phones[name],nickname:name,password,confirm:password,agree:true,question:"你给梦想中的小院取了什么名字？",answer:"果园小屋",remember:true}),undefined)
  }
  const reload = () => { setActivePinia(createPinia()); return useAppStore() }
  let s = reload()
  assert.equal(s.apiConfigs.length,0)
  await access('register','A')
  s.apiConfigs.push({id:'a',apiKey:'private'})
  s.videoApiConfigs.push({id:1,apiKey:'video'})
  s.ttsApiConfigs.push({id:2,apiKey:'speech'})
  s.saveVideoApis()
  s.saveTtsApis()
  s.setActiveVideoApi(1)
  s.setActiveTtsApi(2)
  s.updatePreferences({allowModels:false})
  assert.equal(s.activeVideoApi,null)
  assert.equal(s.activeTtsApi,null)
  s.updatePreferences({allowModels:true})
  s.saveApis()
  s.setActiveApi('a')
  s.updatePreferences({nickname:'青山',region:'青岛',avatar:'local-avatar',allowModels:false})
  assert.equal(s.activeApi,null)
  s.updatePreferences({allowModels:true})
  const before=s.notices.length
  s.addReport({title:'private'})
  assert.equal(s.notices.length,before+1)
  s.updatePreferences({work:false})
  s.addVideo({title:'private'})
  assert.equal(s.notices.length,before+1)
  s.addFav({kind:'template',refId:'private'})
  s.logout()
  assert.equal(s.activeApi,null)
  await access('register','B')
  assert.equal(s.videoApiConfigs.length+s.ttsApiConfigs.length,0)
  assert.equal(s.apiConfigs.length,0)
  assert.equal(s.favorites.length,0)
  assert.ok(![...s.videos,...s.reports].some(x=>x.title==='private'))
  assert.equal(s.preferences.region,'')
  assert.equal(s.preferences.avatar,'')
  assert.equal(s.notices.some(n=>n.detail==='private'),false)
  s.addReport({title:'B'})
  await access('login','A')
  assert.equal(s.activeApi.apiKey,'private')
  assert.equal(s.displayName,'青山')
  assert.equal(s.preferences.region,'青岛')
  assert.equal(s.preferences.work,false)
  assert.equal(s.activeVideoApi.apiKey,'video')
  assert.equal(s.activeTtsApi.apiKey,'speech')
  s.clearLocalData()
  assert.equal(s.notices.length,0)
  assert.equal(s.displayName,'青山')
  assert.equal(s.activeApi,null)
  s = reload()
  assert.equal(s.activeApiId,'')
  assert.equal(s.videoApiConfigs.length+s.ttsApiConfigs.length,0)
  assert.equal(s.reports.length+s.videos.length+s.favorites.length+s.apiConfigs.length,0)
  await access('login','B')
  assert.equal(s.reports[0].title,'B')
  assert.equal(data.get('zn_apis'),'[{"id":"legacy"}]')
})

test('H3 图生视频保留首帧与时长，关闭自动配音', async t => {
  const calls = responses(t, {task_id:'test'}, {task:{status:'success',content:{url:'clip'}}})
  const model = {...cfg,model:'MiniMax-H3',protocol:'minimax-v2',baseUrl:'https://example.invalid/v1'}
  assert.equal(await generateRealVideo(model,{...clip,duration:'15 秒'}),'clip')
  assert.equal(calls[0].url,'https://example.invalid/v2/video_generation')
  const body = calls[0].body
  assert.equal(body.content[1].image_url.url,clip.image)
  assert.equal(body.ratio,'adaptive')
  assert.equal(body.duration,15)
  assert.equal(body.generate_audio,false)
})

test('纯文本视频模型拒绝首帧；完成但无链接不会继续轮询', async t => {
  const calls = responses(t, {id:'x'}, {status:'completed'})
  await assert.rejects(generateRealVideo({...cfg,protocol:'videos',model:'T2V-01'},clip),/首帧/)
  assert.equal(calls.length,0)
  await assert.rejects(generateRealVideo({...cfg,protocol:'videos'},clip),/下载地址/)
})
