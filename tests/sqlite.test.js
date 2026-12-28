import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../electron/database.cjs'

test('SQLite 迁移和批量修改可回滚，重启后不会重复导入', t => {
  const dir = mkdtempSync(join(tmpdir(), 'xiangyun-db-'))
  const file = join(dir, 'xiangyun.db')
  let db = openDatabase(file)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const key = 'user:A:zn_reports'
  const entries = [[key, '[{"id":1}]'], ['guest:zn_reports', '[]']]
  assert.throws(() => db.batch([...entries, ['zn_reports', '[]']], true))
  assert.equal(db.read(key), null)
  assert.equal(db.batch(entries, true), true)
  assert.throws(() => db.batch([[key, '[]'], ['guest:zn_videos','invalid']]))
  assert.equal(db.read(key), entries[0][1])
  db.close()
  db = openDatabase(file)
  assert.equal(readFileSync(file).subarray(0,15).toString(), 'SQLite format 3')
  assert.equal(db.read(key), entries[0][1])
  assert.equal(db.read('user:B:zn_reports'), null)
  db.batch([[key,null]])
  assert.equal(db.batch(entries,true),false)
  assert.equal(db.read(key),null)
  assert.equal(db.read('guest:zn_reports'),'[]')
})

test('加密不可用时拒绝明文保存，并回滚关联写入', () => {
  const db = openDatabase(':memory:', {encryptString(){throw Error('unavailable')}})
  try {
    assert.throws(() => db.batch([['guest:zn_active_api','"a"'],['guest:zn_apis','[]']]),/unavailable/)
    assert.equal(db.read('guest:zn_active_api'),null)
  } finally { db.close() }
})

test('桌面适配器仅迁移有归属的旧数据，清空后不重复导入', async t => {
  const db = openDatabase(':memory:')
  const source = {'guest:zn_reports':'[{"id":5}]', zn_user:'{"phone":"A"}', zn_reports:'[]'}
  Object.defineProperties(source, {
    getItem: {value:k=>source[k]},
    removeItem: {value:k=>delete source[k]}
  })
  const previous = Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:source})
  globalThis.desktopStorage = {...db,migrate:items=>db.batch(items,true)}
  t.after(() => {
    delete globalThis.desktopStorage
    if (previous) Object.defineProperty(globalThis,'localStorage',previous)
    else delete globalThis.localStorage
    db.close()
  })
  const storage = await import('../src/stores/storage.js?desktop-test')
  storage.initializeStorage()
  assert.deepEqual(Object.keys(source),['zn_reports'])
  assert.equal(storage.read('zn_user').phone,'A')
  assert.equal(storage.read('guest:zn_reports')[0].id,5)
  storage.writeBatch([['guest:zn_reports',[]]])
  source['guest:zn_reports']='[{"id":5}]'
  storage.initializeStorage()
  assert.deepEqual(storage.read('guest:zn_reports'),[])
})
