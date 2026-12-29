import { useAppStore } from '../stores/app'
import { createRouter, createWebHashHistory } from 'vue-router'
import MainLayout from '../layouts/MainLayout.vue'
import Home from '../views/Home.vue'

// 首页直接打包；其余页面按需加载，启动时只解析首页需要的代码。
// 应用空闲后 prefetchPages() 会提前把这些页面下载好，点进去时不需要再等。
const pages = {
  Agriculture: () => import('../views/Agriculture.vue'),
  Tourism: () => import('../views/Tourism.vue'),
  VideoStudio: () => import('../views/VideoStudio.vue'),
  ModelCenter: () => import('../views/ModelCenter.vue'),
  Profile: () => import('../views/Profile.vue'),
  MyReports: () => import('../views/MyReports.vue'),
  MyVideos: () => import('../views/MyVideos.vue'),
  Favorites: () => import('../views/Favorites.vue'),
  Auth: () => import('../views/Auth.vue'),
  Settings: () => import('../views/Settings.vue')
}
const { Agriculture, Tourism, VideoStudio, ModelCenter, Profile, MyReports, MyVideos, Favorites, Auth, Settings } = pages
export const prefetchPages = () => Object.values(pages).forEach(load => load().catch(() => {}))

const routes = [
  { path: '/auth', component: Auth, meta: { standalone: true } },
  {
    path: '/', component: MainLayout, children: [
      { path: '', component: Home, meta: { title: '乡韵智创' } },
      { path: 'agriculture', component: Agriculture, meta: { title: 'AI 助农' } },
      { path: 'tourism', component: Tourism, meta: { title: 'AI 文旅' } },
      { path: 'video', component: VideoStudio, meta: { title: 'AI 视频创作' } },
      { path: 'models', component: ModelCenter, meta: { title: '模型服务中心' } },
      { path: 'profile', component: Profile, meta: { title: '个人中心' } },
      { path: 'profile/reports', component: MyReports, meta: { title: '我的分析报告' } },
      { path: 'profile/videos', component: MyVideos, meta: { title: '我的视频作品' } },
      { path: 'profile/favorites', component: Favorites, meta: { title: '我的收藏' } },
      { path: 'settings', component: Settings, meta: { title: '设置' } }
    ]
  },
  { path: '/:pathMatch(.*)*', redirect: '/' }
]

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes,
  // 等离场动画结束后再滚动，避免页面“跳一下”
  scrollBehavior: (to, from, saved) => new Promise(resolve => {
    if (to.path === from.path) return resolve(false)
    setTimeout(() => resolve(saved || { top: 0 }), 180)
  })
})

router.beforeEach(to => {
  const store = useAppStore()
  if (store.user && store.user.expires <= Date.now()) store.logout()
  if (to.path === '/auth' && store.isLoggedIn) return '/'
  if (!store.isLoggedIn && /^\/(profile|settings|models)(\/|$)/.test(to.path)) {
    return {path:'/auth', query:{next:to.fullPath}}
  }
})

export default router
