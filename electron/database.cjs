const { DatabaseSync } = require('node:sqlite')

function checkKey(key) {
  if (typeof key !== 'string' || !/^(zn_user|(?:guest|account:[a-f0-9-]+|user:[^:]+):zn_(reports|videos|favorites|apis|video_apis|tts_apis|active_api|active_video_api|active_tts_api|default_model|preferences|notices))$/.test(key)) {
    throw Error('无效的存储键')
  }
}

function openDatabase(filename, secrets) {
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS app_data (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS users (
      phone TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, nickname TEXT NOT NULL,
      salt TEXT NOT NULL, hash BLOB NOT NULL, failures INTEGER NOT NULL DEFAULT 0,
      until INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS cloud_session (slot INTEGER PRIMARY KEY CHECK(slot=1), value BLOB NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS remembered (slot INTEGER PRIMARY KEY CHECK(slot=1), value BLOB NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY) STRICT;
  `)
  if (!db.prepare('PRAGMA table_info(users)').all().some(column=>column.name==='recovery')) {
    db.exec('ALTER TABLE users ADD COLUMN recovery TEXT')
  }
  const select = db.prepare('SELECT value FROM app_data WHERE key = ?')
  const put = db.prepare('INSERT INTO app_data VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
  const remove = db.prepare('DELETE FROM app_data WHERE key = ?')
  const migrated = db.prepare("SELECT 1 FROM migrations WHERE name='scoped-local-storage'")
  function read(key) {
    checkKey(key)
    const row = select.get(key)
    if (!row) return null
    return /:zn_(?:video_|tts_)?apis$/.test(key) ? secrets.decryptString(Buffer.from(row.value, 'base64')) : row.value
  }
  function batch(entries, importing = false) {
    if (importing && migrated.get()) return false
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const [key, value] of entries) {
        checkKey(key)
        if (importing && key.startsWith('account:')) throw Error('禁止导入账号数据')
        if (importing && select.get(key)) {
          if (read(key) !== value) throw Error('旧数据冲突')
          continue
        }
        if (value === null) {
          if (!importing) remove.run(key)
          continue
        }
        if (typeof value !== 'string') throw Error('无效的数据')
        const parsed = JSON.parse(value)
        if (/:zn_(apis|video_apis|tts_apis|reports|videos|favorites|notices)$/.test(key) && !Array.isArray(parsed)) throw Error('列表格式错误')
        const encoded = /:zn_(?:video_|tts_)?apis$/.test(key) ? secrets.encryptString(value).toString('base64') : value
        put.run(key, encoded)
        if (importing && read(key) !== value) throw Error('迁移校验失败')
      }
      if (importing) db.exec("INSERT INTO migrations VALUES ('scoped-local-storage')")
      db.exec('COMMIT')
      return true
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  const accounts = {
    find(phone) {
      const row = db.prepare('SELECT * FROM users WHERE phone=?').get(phone)
      if (row) row.recovery = JSON.parse(row.recovery)
      return row
    },
    insert({phone,id,nickname,salt,hash,recovery}) {
      db.prepare('INSERT INTO users(phone,id,nickname,salt,hash,recovery) VALUES(?,?,?,?,?,?)')
        .run(phone,id,nickname,salt,Buffer.from(hash),JSON.stringify(recovery))
    },
    saveRecovery(phone,recovery) {
      db.prepare('UPDATE users SET recovery=? WHERE phone=?').run(JSON.stringify(recovery),phone)
    },
    resetPassword(phone,salt,hash,recovery) {
      db.prepare('UPDATE users SET salt=?,hash=?,recovery=?,failures=0,until=0 WHERE phone=?')
        .run(salt,Buffer.from(hash),JSON.stringify(recovery),phone)
    },
    attempt(phone, failures, until) {
      db.prepare('UPDATE users SET failures=?, until=? WHERE phone=?').run(failures,until,phone)
    },
    remember(session, persist) {
      if (!persist || !session) return db.exec('DELETE FROM remembered')
      const data = secrets.encryptString(JSON.stringify(session))
      db.prepare('INSERT OR REPLACE INTO remembered VALUES (1,?)').run(data)
    },
    restore() {
      const row = db.prepare('SELECT value FROM remembered').get()
      if (!row) return null
      try { return JSON.parse(secrets.decryptString(Buffer.from(row.value))) }
      catch { db.exec('DELETE FROM remembered'); return null }
    }
  }
  const cloudVault = {
    remember(session,persist) {
      if (!session || !persist) return db.exec('DELETE FROM cloud_session')
      db.prepare('INSERT OR REPLACE INTO cloud_session VALUES (1,?)').run(secrets.encryptString(JSON.stringify(session)))
    },
    restore() {
      const row=db.prepare('SELECT value FROM cloud_session').get()
      if (!row) return null
      try { return JSON.parse(secrets.decryptString(Buffer.from(row.value))) }
      catch { db.exec('DELETE FROM cloud_session'); return null }
    }
  }
  return { cloudVault, accounts, read, batch, close: () => db.close() }
}
module.exports = { openDatabase }
