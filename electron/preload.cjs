const { contextBridge, ipcRenderer } = require('electron')

function call(op, data) {
  const result = ipcRenderer.sendSync('app-storage', op, data)
  if (!result?.ok) throw Error('本地数据库操作失败，请检查磁盘空间和系统凭据。')
  return result.value
}
contextBridge.exposeInMainWorld('desktopStorage', {
  cloud: () => call('cloud'),
  refresh: () => ipcRenderer.invoke('account-refresh'),
  authenticate: (mode, input) => ipcRenderer.invoke('account-auth', mode, input),
  current: () => call('current'),
  logout: () => call('logout'),
  read: key => call('read', key),
  batch: entries => call('batch', entries),
  migrate: entries => call('migrate', entries)
})

contextBridge.exposeInMainWorld('desktop', {
  saveVideo: (arrayBuffer, filename) => ipcRenderer.invoke('save-video', arrayBuffer, filename),
  // 配音合成：{ videoUrl, captions, tts:{ base, apiKey, model, voice } } → { url, timeline }
  composeVoice: opt => ipcRenderer.invoke('compose-voice', opt),
  // 语音模型测试：{ base, apiKey, model, voice, protocol } → { sec, bytes, audio(base64 mp3) }
  testTts: cfg => ipcRenderer.invoke('tts-test', cfg)
})
