import test from 'node:test'
import assert from 'node:assert/strict'
import {createService} from '../server/accounts/service.mjs'
import {accountServer} from '../server/accounts/http.mjs'
import {cloudAuth} from '../electron/cloud.mjs'
import {once} from 'node:events'

const phone='13800000001'
const input={phone,nickname:'农场',password:'Fruit123456',confirm:'Fruit123456',agree:true,remember:true}
const secret='testing-only-not-for-use-in-production'
const vault=()=>({restore(){return this.saved},remember(v){this.saved=v}})

test('两台设备使用真实 HTTP 同步账号，重置密码立即撤销旧会话', async t=>{
  let time=Date.now(), code
  const svc=createService({file:':memory:',secret,send:async(p,m,c)=>{code=c},now:()=>time})
  const server=accountServer(svc,[])
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();svc.close()})
  const url='http://127.0.0.1:'+server.address().port
  const store=vault(), a=cloudAuth(url,store), b=cloudAuth(url,vault()), recovery=cloudAuth(url,vault())
  assert.ok((await a.authenticate('register',input)).error)
  assert.ok((await a.authenticate('sms',{phone,purpose:'register'})).sent)
  assert.ok((await a.authenticate('sms',{phone,purpose:'register'})).error)
  assert.ok((await a.authenticate('reset',{...input,code})).error)
  const first=await a.authenticate('register',{...input,code})
  assert.equal(first.user.nickname,input.nickname)
  assert.equal((await cloudAuth(url,store).refresh()).id,first.user.id)
  assert.equal((await b.authenticate('login',input)).user.id,first.user.id)
  await a.authenticate('profile',{nickname:'果园'})
  assert.equal((await b.refresh()).nickname,'果园')
  time+=61000
  assert.ok((await recovery.authenticate('sms',{phone,purpose:'reset'})).sent)
  const changed={phone,code,password:'Garden23456',confirm:'Garden23456'}
  assert.ok((await recovery.authenticate('reset',changed)).reset)
  assert.ok((await recovery.authenticate('reset',changed)).error)
  assert.equal(await a.refresh(),null)
  assert.equal(await b.refresh(),null)
  assert.ok((await recovery.authenticate('login',input)).error)
  assert.equal((await recovery.authenticate('login',changed)).user.id,first.user.id)
})

test('验证码过期、试错上限、发送失败和非法服务地址',async t=>{
  let time=100,code,fail=false
  const svc=createService({file:':memory:',secret,now:()=>time,send:async(p,m,c)=>{if(fail)throw Error();code=c}})
  t.after(()=>svc.close())
  const send=()=>svc.handle('sms',{phone,purpose:'register'},'local')
  const register=code=>svc.handle('register',{...input,code},'local')
  await send()
  for(let i=0;i<5;i++) assert.ok((await register('000000')).error)
  assert.ok((await register(code)).error)
  time+=61000
  await send()
  time+=300001
  assert.ok((await register(code)).error)
  fail=true
  assert.ok((await send()).error)
  assert.ok((await register(code)).error)
  assert.throws(()=>cloudAuth('http://example.org',vault()),/HTTPS/)
})
