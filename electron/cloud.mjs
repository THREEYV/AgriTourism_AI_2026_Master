export function cloudAuth(endpoint, vault) {
  const url = new URL(endpoint)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) {
    throw Error('云账号服务必须使用 HTTPS')
  }
  if (url.username || url.password || url.search || url.hash) throw Error('账号服务地址无效')
  const base = url.href.replace(/\/+$/, '')
  const saved = vault.restore()
  let token = saved?.base===base ? saved.token : null
  let user = null
  let busy = false
  async function request(mode, input={}, bearer) {
    const headers = {'Content-Type':'application/json'}
    if (bearer) headers.Authorization = 'Bearer '+bearer
    const response = await fetch(base+'/'+mode,{
      method:'POST', headers, body:JSON.stringify(input), redirect:'error',
      signal:AbortSignal.timeout(15000), credentials:'omit'
    })
    const data = await response.json()
    if (!response.ok && !data.error) throw Error('云账号请求失败')
    return data
  }
  function clear() {
    token = user = null
    vault.remember(null)
  }
  function logout() {
    const old = token
    clear()
    if (old) void request('logout',{},old).catch(()=>{})
  }
  function current() {
    if (user && user.expires<=Date.now()) clear()
    return user
  }
  async function refresh() {
    if (!token) return null
    const old = token
    try {
      const reply=await request('session',{},old)
      if (old !== token) return current()
      if (reply.expired) clear()
      else if (reply.user) user = reply.user
      else user = null
    } catch { if (token===old) user=null }
    return current()
  }
  async function authenticate(mode,input) {
    if (mode==='profile' && current()) {
      const old=token
      const reply=await request('profile',{nickname:input.nickname},old)
      if (old!==token || !reply.user) return {error:reply.error || '会话失效'}
      user=reply.user
      return {user}
    }
    if (!['login','register','reset','sms'].includes(mode) || busy || current()) return {error:'操作不可用，请重试'}
    busy=true
    try {
      const reply=await request(mode,input)
      if (reply.error) return {error:reply.error}
      if (mode==='sms') return {sent:reply.sent}
      if (mode==='reset') return {reset:reply.reset}
      if (!reply.user || !reply.token) throw Error('登录响应异常')
      vault.remember({base,token:reply.token},input.remember===true)
      user=reply.user
      token=reply.token
      return {user}
    } catch { return {error:'无法连接云账号服务或保存会话，请检查网络和配置'} }
    finally { busy=false }
  }
  return {cloud:true,current,logout,refresh,authenticate}
}
