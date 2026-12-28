import { timingSafeEqual } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase } from '../electron/database.cjs'
import { createAuth, validate } from '../electron/auth.mjs'

const input = {phone:'13800000001', nickname:'测试', password:'Garden123456', confirm:'Garden123456', agree:true,question:"你给梦想中的小院取了什么名字？",answer:"果园小屋"}

test('注册校验拒绝非法手机号、空昵称、弱密码、不同确认密码和未同意协议', () => {
  for (const patch of [{phone:'abc'},{phone:'12345678901'},{nickname:' '},{password:'1234567890',confirm:'1234567890'},{confirm:''},{agree:false}]) {
    assert.ok(validate('register',{...input,...patch}))
  }
  assert.equal(validate('register',input),undefined)
})

test('SQLite 账号密码验证、持久锁定、会话过期和退出', async t => {
  const db = openDatabase(':memory:',{encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()})
  t.after(()=>db.close())
  let time = 1000
  const start = () => createAuth(db.accounts,()=>time)
  let auth = start()
  assert.ok((await auth.authenticate('login',input)).error)
  const {user} = await auth.authenticate('register',input)
  assert.equal(user.nickname,input.nickname)
  assert.equal(user.hash,undefined)
  assert.equal(start().current(),null)
  auth.logout()
  assert.match((await auth.authenticate('register',input)).error,/已在本机注册/)
  for(let i=0;i<5;i++) {
    const result = await auth.authenticate('login',{...input,password:'wrong'})
    assert.match(result.error,i===4?/锁定/:/不正确/)
  }
  auth = start()
  assert.match((await auth.authenticate('login',input)).error,/锁定/)
  time += 900001
  const logged = await auth.authenticate('login',{...input,remember:true})
  assert.equal(logged.user.id,user.id)
  assert.equal(start().current().id,user.id)
  time += 7*86400000
  assert.equal(auth.current(),null)
  assert.equal(start().current(),null)
  await auth.authenticate('login',{...input,remember:true})
  auth.logout()
  assert.equal(start().current(),null)
  const other = {...input,phone:'13900000002'}
  await auth.authenticate('register',other)
  assert.notDeepEqual(db.accounts.find(other.phone).hash,db.accounts.find(input.phone).hash)
})

test('本机密保注册、旧账号补设、锁定及密码重置', async t=>{
  const db=openDatabase(':memory:')
  t.after(()=>db.close())
  let time=1000
  const auth=createAuth(db.accounts,()=>time,(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b)))
  assert.ok((await auth.authenticate('register',{...input,answer:''})).error)
  const first=await auth.authenticate('register',input)
  const row=db.accounts.find(input.phone)
  assert.ok(!JSON.stringify(row.recovery).includes(input.answer))
  db.accounts.saveRecovery(input.phone,null)
  assert.ok((await auth.authenticate('security',{...input,password:'wrong'})).error)
  assert.equal((await auth.authenticate('security',input)).updated,true)
  auth.logout()
  const reset={...input,password:'NewGarden5678',confirm:'NewGarden5678'}
  for(let i=0;i<5;i++) assert.ok((await auth.authenticate('reset',{...reset,answer:'wrong'})).error)
  assert.match((await auth.authenticate('reset',reset)).error,/锁定/)
  time+=900001
  assert.ok((await auth.authenticate('reset',reset)).reset)
  assert.ok((await auth.authenticate('login',input)).error)
  assert.equal((await auth.authenticate('login',reset)).user.id,first.user.id)
})
