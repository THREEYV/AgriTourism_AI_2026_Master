// Electron 外壳：本地起一个静态服务加载打包后的 dist，避免 file:// 下路由/资源问题
const { app, BrowserWindow, shell, Menu, dialog, ipcMain, safeStorage, nativeTheme } = require('electron')
const path = require('node:path')
const http = require('node:http')
const fs = require('node:fs')

// 应用身份：任务栏/窗口显示“乡韵智创”，而不是 Electron
app.setName('乡韵智创')
app.setAppUserModelId('com.xiangyun.ai')
// 原生标题栏/系统控件统一用浅色，和白色界面一致
nativeTheme.themeSource = 'light'

const DIST = path.join(__dirname, '..', 'dist')
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4'
}

function startServer() {
  const server = http.createServer((req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
      let file = path.normalize(path.join(DIST, urlPath === '/' ? 'index.html' : urlPath))
      if (!file.startsWith(DIST)) { res.writeHead(403); res.end('forbidden'); return }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
      const ext = path.extname(file).toLowerCase()
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
      fs.createReadStream(file).pipe(res)
    } catch {
      res.writeHead(500); res.end('error')
    }
  })

  // 保持旧版来源不变，以便迁移 localStorage。
  return new Promise((resolve, reject) => {
    let attempt = 0
    const onListening = () => resolve(server)
    server.once('listening',onListening)
    const listen = () => {
      const onError = err => {
        server.removeListener('error', onError)
        if (err.code === 'EADDRINUSE' && attempt < 20) {
          attempt += 1
          setTimeout(listen, 300)
        } else {
          server.removeListener('listening',onListening)
          reject(err)
        }
      }
      server.once('error', onError)
      server.listen(47821, '127.0.0.1')
    }
    listen()
  })
}

let mainWindow = null
let server = null
let storage
async function setupStorage(port) {
  const origin = 'http://127.0.0.1:' + port
  storage = require('./database.cjs').openDatabase(path.join(app.getPath('userData'), 'xiangyun.db'), safeStorage)
  const { createAuth } = await import('./auth.mjs')
  const { timingSafeEqual } = require('node:crypto')
  const endpoint = require('./features.json').cloudAccounts && process.env.XY_AUTH_URL
  const auth = endpoint
    ? (await import('./cloud.mjs')).cloudAuth(endpoint, storage.cloudVault)
    : createAuth(storage.accounts, Date.now, (a,b) => timingSafeEqual(Buffer.from(a), Buffer.from(b)))
  ipcMain.handle('account-refresh', event => {
    checkSource(event)
    return auth.cloud ? auth.refresh() : auth.current()
  })
  function checkSource(event) {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
        new URL(event.senderFrame.url).origin !== origin) throw Error('非法来源')
  }
  ipcMain.handle('account-auth', async (event, mode, input) => {
    checkSource(event)
    try { return await auth.authenticate(mode, input) }
    catch { return {error:'账号验证失败，请检查本机存储后重试'} }
  })
  ipcMain.on('app-storage', (event, op, data) => {
    try {
      checkSource(event)
      let value
      if (op === 'cloud') value = !!auth.cloud
      else if (op === 'current') value = auth.current()
      else if (op === 'logout') auth.logout()
      else if (op === 'migrate') value = storage.batch(data, true)
      else {
        const user = auth.current()
        const keys = op === 'read' ? [data] : data.map(([key]) => key)
        if (!user || !keys.every(k => typeof k === 'string' && k.startsWith('account:' + user.id + ':'))) {
          throw Error('无权访问')
        }
        if (op === 'read') value = storage.read(data)
        else if (op === 'batch') value = storage.batch(data)
        else throw Error('非法操作')
      }
      event.returnValue = { ok: true, value }
    } catch (error) {
      console.error('SQLite 操作失败', error.code || error.name)
      event.returnValue = { ok: false }
    }
  })
}

// 内置 LLM 代理：与 npm run proxy 相同逻辑，解决第三方接口的浏览器跨域限制。
// 前端直连失败时会自动回退到 127.0.0.1:8787。端口被占用时静默跳过。
function startLLMProxy() {
  const proxy = http.createServer(async (req, res) => {
    const origin = 'http://127.0.0.1:47821'
    if (req.headers.origin !== origin) { res.writeHead(403); res.end(); return }
    res.setHeader('access-control-allow-origin', origin)
    res.setHeader('access-control-allow-headers', '*')
    res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS')
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
    if (!/^Bearer +\S/i.test(req.headers.authorization || '')) { res.writeHead(401); res.end(); return }
    const target = req.headers['x-llm-target']
    if (!target || !/^https?:\/\//i.test(String(target))) {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'missing x-llm-target' } }))
      return
    }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    try {
      const upstream = await fetch(String(target).replace(/\/+$/, '') + req.url, {
        method: req.method,
        headers: {
          'content-type': 'application/json',
          authorization: req.headers.authorization || ''
        },
        body: req.method === 'GET' ? undefined : Buffer.concat(chunks)
      })
      const text = await upstream.text()
      res.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') || 'application/json' })
      res.end(text)
    } catch (e) {
      res.writeHead(502, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: '代理请求失败：' + e.message } }))
    }
  })
  proxy.on('error', () => {})
  proxy.listen(8787, '127.0.0.1', () => {})
}

startLLMProxy()

async function createWindow() {
  try {
    server = await startServer()
  } catch (e) {
    dialog.showErrorBox('无法启动', '本地端口 47821 被占用，程序可能已经在运行。请关闭已有窗口后重试。')
    app.quit()
    return
  }
  const port = server.address().port
  try {
    await setupStorage(port)
  } catch (error) {
    dialog.showErrorBox('数据库初始化失败', error.message)
    app.quit()
    return
  }
  const iconPath = path.join(DIST, 'xiangyun.png')
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 700,
    title: '乡韵智创 - 面向乡旅营销传播的AI分析创作一体化平台',
    backgroundColor: '#f5f7f4',
    icon: iconPath,
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, spellcheck: false }
  })
  Menu.setApplicationMenu(null)
  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  await mainWindow.loadURL(`http://127.0.0.1:${port}/`)
  mainWindow.on('closed', () => { mainWindow = null })
}

// 单实例：再次双击时聚焦已有窗口，而不是再起一个（新实例会抢端口，导致数据看起来是新的）
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })
  app.whenReady().then(createWindow)
}

app.on('window-all-closed', () => {
  if (server) server.close()
  app.quit()
})

app.on('will-quit', () => storage?.close())
