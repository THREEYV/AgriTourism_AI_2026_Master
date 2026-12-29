import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import router, { prefetchPages } from './router'
import { useAppStore } from './stores/app'
import App from './App.vue'
import './style.css'
import './styles/enhance.css'
import './styles/douyin.css'
import './styles/select.css'

import { auth, cloudEnabled, sessionKey } from './stores/auth.js'
import { initializeStorage } from './stores/storage.js'

async function start() {
  initializeStorage()
  if (cloudEnabled) await auth.refresh()
  const pinia = createPinia()
  const app = createApp(App).use(pinia)
  const store = useAppStore(pinia)
  function expire() {
    if (store.user && Date.now() >= store.user.expires) {
      store.logout()
      router.replace('/auth')
    }
  }
  watch(() => store.user, (user, _, cleanup) => {
    if (!user) return
    const timer = setTimeout(expire, Math.max(0, user.expires - Date.now()))
    cleanup(() => clearTimeout(timer))
  }, { immediate:true })
  window.addEventListener('focus', expire)
  if (!window.desktopStorage) window.addEventListener('storage', e => {
    if (e.key === sessionKey || e.key === null ||
        (store.user && e.key==='xy.local.account.'+store.user.phone && !auth.current())) location.reload()
  })
  if (cloudEnabled) {
    let checking = false
    async function checkSession() {
      if (!store.user || checking) return
      checking = true
      const revision = store.revision
      try {
        const next = await auth.refresh()
        if (revision !== store.revision) return
        if (next?.id !== store.user.id) {
          store.logout()
          router.replace('/auth')
        } else store.user.nickname = next.nickname
      } finally { checking = false }
    }
    setInterval(checkSession,60000)
    window.addEventListener('focus',checkSession)
  }
  app.use(router).mount('#app')
  setTimeout(prefetchPages, 1000)
}
start().catch(error => {
  document.getElementById('app').textContent = '启动失败：' + error.message
  throw error
})
