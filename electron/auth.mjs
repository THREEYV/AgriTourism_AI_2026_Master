const encoder = new TextEncoder()
const invalid = '手机号或密码不正确'
const locked = '密码连续错误 5 次，账号已锁定 15 分钟'
const iterations = 600000

export async function derive(password, salt) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations, salt: encoder.encode(salt)
  }, material, 256)
  return Array.from(new Uint8Array(bits))
}

function equal(a, b) {
  let diff = a.length ^ b.length
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

export function validate(mode, input) {
  if (!['login', 'register', 'reset'].includes(mode)) return '无效操作'
  const { phone, password, confirm, nickname, agree } = input
  if (typeof phone !== 'string' || !/^1[3-9][0-9]{9}$/.test(phone)) return '请输入正确的 11 位中国大陆手机号'
  if (typeof password !== 'string' || !password || password.length > 128) return '请输入密码，最多 128 个字符'
  if (mode !== 'login') {
    if (mode === 'register' && (typeof nickname !== 'string' || !nickname.trim() || nickname.trim().length > 24)) return '请输入 1 至 24 个字符的昵称'
    if (password.length < 10 || !/\p{L}/u.test(password) || !/[0-9]/.test(password)) return '密码至少 10 位，需包含字母和数字'
    if (confirm !== password) return '两次输入的密码不一致'
    if (mode === 'register' && agree !== true) return '请先阅读并同意用户协议与隐私政策'
  }
}

export const questions = [
  '你最难忘的一次乡村旅行去了哪里？',
  '你小时候最喜欢的一道家乡菜是什么？',
  '你给梦想中的小院取了什么名字？',
  '你最想重游的乡村景点叫什么？'
]
const normalize = value => typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : ''
async function makeRecovery(input) {
  const answer = normalize(input.answer)
  if (!questions.includes(input.question)) return {error:'请选择密保问题'}
  if (answer.length<3 || answer.length>128 || answer===normalize(input.password) || answer===input.phone) {
    return {error:'密保答案需为 3 至 128 个字符，且不能与密码或手机号相同'}
  }
  const salt = crypto.randomUUID()
  return {question:input.question,salt,hash:await derive(answer,salt),failures:0,until:0}
}

export function createAuth(repo, now = Date.now, compare = equal) {
  let busy = false
  let session = repo.restore()
  function logout() {
    repo.remember(null)
    session = null
  }
  function current() {
    if (!session) return null
    if (!session.version || session.expires <= now()) { logout(); return null }
    const account = repo.find(session.phone)
    if (!account || account.id !== session.id || (session.version && session.version !== account.salt)) return null
    return { id: account.id, phone: account.phone, nickname: account.nickname, hasRecovery: !!account.recovery, expires: session.expires }
  }
  async function authenticate(mode, input) {
    if (busy) return {error:'正在验证，请稍候'}
    const setting = mode === 'security'
    const error = validate(setting ? 'login' : mode, input)
    if (error) return {error}
    const active = current()
    if (setting ? active?.phone !== input.phone : !!active) return {error:'请检查当前登录状态'}
    busy = true
    try {
      const {phone, password, nickname} = input
      let account = repo.find(phone)
      if (mode === 'register' && account) return {error:'该手机号已在本机注册，请直接登录'}
      const time = now()
      if (mode === 'reset') {
        const recovery = account?.recovery
        if (!recovery) return {error:'该账号未设置本机密保，请先登录并在设置中补设'}
        if (recovery.until>time) return {error:'密保验证已锁定，请稍后重试'}
        const answer = normalize(input.answer)
        const candidate = await derive(answer.slice(0,128),recovery.salt)
        if (input.question !== recovery.question || answer.length>128 || !compare(candidate,recovery.hash)) {
          const failures = recovery.failures+1
          repo.saveRecovery(phone,{...recovery,failures:failures%5,until:failures>=5?time+900000:0})
          return {error:failures>=5?'密保验证失败 5 次，已锁定 15 分钟':'密保问题或答案不正确'}
        }
        if (answer===normalize(password)) return {error:'新密码不能与密保答案相同'}
        const salt = crypto.randomUUID()
        repo.resetPassword(phone,salt,await derive(password,salt),{...recovery,failures:0,until:0})
        logout()
        return {reset:true}
      }
      if (account?.until > time) return {error:'账号已锁定，请在 ' + Math.ceil((account.until-time)/60000) + ' 分钟后重试'}
      const salt = account?.salt ?? crypto.randomUUID()
      const hash = await derive(password, salt)
      if (mode === 'register') {
        const recovery = await makeRecovery(input)
        if (recovery.error) return recovery
        account = {id:crypto.randomUUID(), recovery, nickname:nickname.trim(), phone, salt, hash, failures:0, until:0}
        repo.insert(account)
      } else {
        if (!account) return {error:invalid}
        if (!compare(hash,account.hash)) {
          const failures = account.failures + 1
          const blocked = failures >= 5
          repo.attempt(phone, blocked ? 0 : failures, blocked ? now()+900000 : 0)
          return {error:blocked ? locked : invalid}
        }
        repo.attempt(phone,0,0)
        if (setting) {
          const recovery = await makeRecovery(input)
          if (recovery.error) return recovery
          if (current()?.id!==account.id) return {error:'登录已失效'}
          repo.saveRecovery(phone,recovery)
          return {updated:true}
        }
      }
      const remember = input.remember === true
      const next = {phone, id:account.id, version:account.salt, expires:now()+(remember ? 168 : 12)*3600000}
      repo.remember(next, remember)
      session = next
      return {user:current()}
    } finally { busy = false }
  }
  return {current, logout, authenticate}
}
