<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Sprout, Compass, House, UserRound, Sparkles, ArrowLeft } from 'lucide-vue-next'
import { useAppStore } from '../stores/app'
const route = useRoute(), router = useRouter(), store = useAppStore()
const nav = [
  { label: '首页', path: '/', icon: House },
  { label: '助农', path: '/agriculture', icon: Sprout },
  { label: '文旅', path: '/tourism', icon: Compass },
  { label: '我的', path: '/profile', icon: UserRound }
]
const title = computed(() => route.meta.title || '乡韵智创')
const isActive = item => route.path === item.path || (item.path !== '/' && route.path.startsWith(item.path))

// 四个主标签之外的页面（模型中心、设置、我的报告等）显示返回按钮
const MAIN_PATHS = ['/', '/agriculture', '/tourism', '/profile']
const showBack = computed(() => !MAIN_PATHS.includes(route.path))
function goBack() {
  if (window.history.state?.back) router.back()
  else router.push('/')
}
</script>
<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="top-left">
        <button v-if="showBack" class="icon-btn top-back" title="返回上一页" aria-label="返回上一页" @click="goBack"><ArrowLeft :size="19"/></button>
        <div class="brand" @click="router.push('/')"><div class="brand-mark"><Sprout :size="21"/></div><div><b>乡韵智创</b><small>XiangYun AI</small></div></div>
      </div>
      <div class="top-actions">
        <transition name="fade" mode="out-in"><span class="top-caption" :key="title">{{ title }}</span></transition>
        <button class="icon-btn" title="模型服务" @click="router.push('/models')"><Sparkles :size="19"/></button>
        <button class="avatar" @click="router.push('/profile')"><img v-if="store.preferences.avatar" :src="store.preferences.avatar" alt="个人中心"><span v-else>{{store.displayName.slice(0,1)}}</span><i v-if="store.unread" class="unread-dot"></i></button>
      </div>
    </header>
    <main class="page-wrap">
      <p v-if="!store.user && route.path !== '/'" class="guest-note">游客作品仅保留到刷新或登录前。<router-link to="/auth">先登录再创作</router-link></p>
      <router-view v-slot="{ Component, route: r }">
        <transition name="page" mode="out-in">
          <component :is="Component" :key="r.path"/>
        </transition>
      </router-view>
    </main>
    <nav class="bottom-nav">
      <button v-for="item in nav" :key="item.path" :class="{ active: isActive(item) }" @click="router.push(item.path)">
        <span class="nav-ind"></span>
        <component :is="item.icon" :size="21"/><span>{{ item.label }}</span>
      </button>
    </nav>
    <footer class="desktop-footer">乡韵智创 · AI赋能乡村产业，智创农文旅新未来</footer>
  </div>
</template>

<style scoped>
.guest-note{margin:0 0 16px;color:#718378;font-size:12px;line-height:1.7;text-align:center}
.guest-note a{color:var(--green);font:inherit;font-weight:600;text-decoration:none;margin-left:6px;border-radius:4px}
.guest-note a:hover{color:var(--green-dark);text-decoration:underline;text-underline-offset:3px}
.guest-note a:focus-visible{outline:2px solid var(--green);outline-offset:3px}
</style>
