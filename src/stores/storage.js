const desktop = globalThis.desktopStorage

export function initializeStorage() {
  if (!desktop) {
    if (globalThis.navigator?.userAgent?.includes('Electron/')) throw Error('桌面存储未加载，请检查应用安装。')
    return
  }
  const entries = Object.keys(localStorage)
    .filter(k => /^(zn_user|(?:guest|user:[^:]+):zn_(reports|videos|favorites|apis|active_api|default_model))$/.test(k))
    .map(k => [k, localStorage.getItem(k)])
  if (entries.length && desktop.migrate(entries)) {
    for (const [key, value] of entries) {
      if (localStorage.getItem(key) === value) localStorage.removeItem(key)
    }
  }
}

export function read(key, fallback) {
  const raw = desktop ? desktop.read(key) : localStorage.getItem(key)
  try { return JSON.parse(raw) ?? fallback } catch { return fallback }
}

export function writeBatch(entries) {
  const values = entries.map(([key, value]) => [key, value === undefined ? null : JSON.stringify(value)])
  if (desktop) return desktop.batch(values)
  for (const [key, value] of values) {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  }
}
