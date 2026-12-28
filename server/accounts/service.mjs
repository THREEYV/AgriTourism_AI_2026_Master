import { DatabaseSync } from 'node:sqlite'
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { derive, validate } from '../../electron/auth.mjs'

const digest = token => createHash('sha256').update(token).digest('hex')
const denied = {error:'登录已失效，请重新登录', expired:true}
const invalidCode = {error:'验证码无效或已过期，请重新获取'}
const limited = {error:'请求过于频繁，请稍后再试'}
const minute = 60000

export function createService({file, send, secret, now = Date.now}) {
  if (!secret || secret.length < 32) throw Error('请配置独立的 OTP_SECRET，至少 32 字符')
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS accounts (
      phone TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, nickname TEXT NOT NULL,
      salt TEXT NOT NULL, hash BLOB NOT NULL, failures INTEGER DEFAULT 0, until INTEGER DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS codes (
      phone TEXT PRIMARY KEY, purpose TEXT, mac BLOB, expires INTEGER, attempts INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tokens (digest TEXT PRIMARY KEY, phone TEXT, expires INTEGER) STRICT;
    CREATE TABLE IF NOT EXISTS limits (name TEXT PRIMARY KEY, hits INTEGER, expires INTEGER) STRICT;
  `)
  const run = (sql,...args) => db.prepare(sql).run(...args)
  const get = (sql,...args) => db.prepare(sql).get(...args)
  const mac = (phone, purpose, code) => createHmac('sha256',secret).update([phone,purpose,code].join(':')).digest()
  const find = phone => get('SELECT * FROM accounts WHERE phone=?',phone)
  const pending = new Set()
  function allow(key, max, ttl) {
    const item = get('SELECT * FROM limits WHERE name=?',key)
    if (!item || item.expires <= now()) {
      run('INSERT OR REPLACE INTO limits VALUES(?,1,?)',key,now()+ttl)
      return true
    }
    if (item.hits >= max) return false
    run('UPDATE limits SET hits=hits+1 WHERE name=?',key)
    return true
  }
  async function sms(phone,purpose,ip) {
    if (!['register','reset'].includes(purpose)) return {error:'无效的短信用途'}
    if (!allow('wait:'+phone,1,minute) || !allow('sms:'+ip,15,60*minute) ||
        !allow('phone:'+phone,5,1440*minute) || !allow('all',100,1440*minute)) return limited
    const reply = {sent:true}
    if (Boolean(find(phone)) !== (purpose==='reset')) return reply
    const code = String(randomInt(100000,1000000))
    try { await send(phone,purpose,code) }
    catch { return {error:'短信服务暂不可用，请稍后重试'} }
    run('INSERT OR REPLACE INTO codes VALUES(?,?,?,?,5)',phone,purpose,mac(phone,purpose,code),now()+5*minute)
    return reply
  }
  function consume(phone,purpose,code) {
    const row = get('SELECT * FROM codes WHERE phone=?',phone)
    if (!row || row.purpose!==purpose || row.expires<=now() || row.attempts<=0) return false
    if (typeof code!=='string' || !/^[0-9]{6}$/.test(code) || !timingSafeEqual(row.mac,mac(phone,purpose,code))) {
      run('UPDATE codes SET attempts=attempts-1 WHERE phone=?',phone)
      return false
    }
    run('DELETE FROM codes WHERE phone=?',phone)
    return true
  }
  function issue(account,remember) {
    const token = randomBytes(32).toString('hex')
    const expires = now() + (remember===true ? 168 : 12)*3600000
    const {phone,id,nickname} = account
    run('INSERT INTO tokens VALUES(?,?,?)',digest(token),phone,expires)
    return {token,user:{phone,id,nickname,expires}}
  }
  async function handle(mode,input,ip,token='') {
    if (mode==='logout') {
      run('DELETE FROM tokens WHERE digest=?',digest(token))
      return {ok:true}
    }
    if (mode==='profile') {
      const {nickname}=input
      if (typeof nickname!=='string'||!nickname.trim()||nickname.trim().length>24) return {error:'昵称需为 1 至 24 个字符'}
      if (!allow('profile:'+ip,30,minute)) return limited
      run('UPDATE accounts SET nickname=? WHERE phone=(SELECT phone FROM tokens WHERE digest=? AND expires>?)',nickname.trim(),digest(token),now())
      mode='session'
    }
    if (mode==='session') {
      const user = get('SELECT a.phone,a.id,a.nickname,t.expires FROM tokens t JOIN accounts a ON t.phone=a.phone WHERE t.digest=? AND t.expires>?',digest(token),now())
      return user ? {user} : denied
    }
    const {phone,password} = input
    if (typeof phone!=='string'||!/^1[3-9][0-9]{9}$/.test(phone)) return {error:'手机号格式不正确'}
    if (!allow('auth:'+ip,60,minute) || pending.has(phone) || pending.size>=16) return limited
    pending.add(phone)
    try {
      if (mode==='sms') return await sms(phone,input.purpose,ip)
      const error = validate(mode,input)
      if (error) return {error}
      const existing = find(phone)
      if (mode==='login') {
        if (existing?.until>now()) return limited
        const hash = Buffer.from(await derive(password, existing?.salt ?? crypto.randomUUID()))
        if (!existing || !timingSafeEqual(hash,existing.hash)) {
          if (existing) {
            const failures = existing.failures+1
            run('UPDATE accounts SET failures=?,until=? WHERE phone=?',failures%5,failures>=5?now()+15*minute:0,phone)
          }
          return {error:'手机号或密码不正确'}
        }
        run('UPDATE accounts SET failures=0,until=0 WHERE phone=?',phone)
        return issue(existing,input.remember)
      }
      if (!consume(phone,mode,input.code) || Boolean(existing)!==(mode==='reset')) return invalidCode
      const salt = crypto.randomUUID()
      const hash = Buffer.from(await derive(password,salt))
      if (mode==='reset') {
        db.exec('BEGIN IMMEDIATE')
        try {
          run('UPDATE accounts SET salt=?,hash=?,failures=0,until=0 WHERE phone=?',salt,hash,phone)
          run('DELETE FROM tokens WHERE phone=?',phone)
          db.exec('COMMIT')
        } catch (err) { db.exec('ROLLBACK'); throw err }
        return {reset:true}
      }
      run('INSERT INTO accounts(phone,id,nickname,salt,hash) VALUES(?,?,?,?,?)',phone,crypto.randomUUID(),input.nickname.trim(),salt,hash)
      return issue(find(phone),input.remember)
    } finally { pending.delete(phone) }
  }
  const clean = setInterval(()=>{
    for (const table of ['codes','tokens','limits']) run('DELETE FROM '+table+' WHERE expires<=?',now())
  }, 10*minute).unref()
  return {handle,close(){clearInterval(clean);db.close()}}
}
