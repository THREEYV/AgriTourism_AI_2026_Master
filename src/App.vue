<script setup>
import { onMounted, onBeforeUnmount } from 'vue'
import ToastHost from './components/ToastHost.vue'
import { useAppStore } from './stores/app'

// 历史数据的归一化统一放在 store 的读取阶段（补 id、升级旧收藏结构）；
// 这里只做一次“每次启动回首页”的清理，不再按颜色识别覆写作品的 productId
// —— 颜色猜测会在每次启动时改写用户数据，反而制造“上传图与素材不符”。
const store = useAppStore()
function onStorage(e) {
  if (window.desktopStorage || !store.user) return
  if (e.key && !e.key.startsWith('account:' + store.user.id + ':')) return
  store.syncExternal()
}

onMounted(() => {
  try { localStorage.removeItem('zn_last_route') } catch {}
  window.addEventListener('storage', onStorage)
})
onBeforeUnmount(() => window.removeEventListener('storage', onStorage))
</script>
<template>
  <!-- 顶层：登录页 ↔ 主框架之间的切换动画 -->
  <router-view v-slot="{ Component, route }">
    <transition name="fade" mode="out-in">
      <component :is="Component" :key="route.matched[0]?.path + store.revision"/>
    </transition>
  </router-view>
  <ToastHost/>
</template>
