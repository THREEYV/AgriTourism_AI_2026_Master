import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {footageAlts} from '../src/data/footage.js'
import {plan} from '../electron/voice.cjs'
import {openDatabase} from '../electron/database.cjs'

test('轮换镜头及缩略图均随项目提供', () => {
  const files = Object.values(footageAlts).flat(Infinity)
  assert.ok(files.length > 100)
  for (const file of files) {
    for (const name of [file,file.replace('.jpg','_s.jpg')]) {
      assert.ok(existsSync(new URL('../public/'+name,import.meta.url)),name)
    }
  }
})

test('配音时间轴逐句排布，无重叠', () => {
  const {items} = plan([1,2,1],10)
  assert.equal(items.length,3)
  for (const [i,item] of items.entries()) {
    assert.ok(item.start + item.len <= (items[i+1]?.start ?? 10))
  }
})

test('SQLite 对三种模型配置统一调用凭据加解密', t => {
  let count = 0
  const db = openDatabase(':memory:', {
    encryptString(value) { count++; return Buffer.from(value) },
    decryptString(bytes) { return bytes.toString() }
  })
  t.after(()=>db.close())
  for (const key of ['apis','video_apis','tts_apis']) {
    const id = 'account:abc:zn_'+key
    const value = JSON.stringify([{apiKey:'test'}])
    db.batch([[id,value]])
    assert.equal(db.read(id),value)
  }
  assert.equal(count,3)
})
