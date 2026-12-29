import { defineStore } from 'pinia'
import { buildAgricultureReport, buildTourismReport } from '../utils/mockAI.js'

import { auth } from './auth.js'
import { read, writeBatch } from './storage.js'

// 旧数据可能没有 id，这里补齐，保证可以打开 / 删除 / 收藏
const withIds = list => (Array.isArray(list) ? list : []).map((x, i) =>
  x && x.id ? x : { ...x, id: Date.now() - (i + 1) * 1000 - Math.floor(Math.random() * 999) })

// 旧版收藏是字符串数组，统一升级为对象结构
const normFavs = list => (Array.isArray(list) ? list : []).map(f =>
  typeof f === 'string'
    ? { key: `template:${f}`, kind: 'template', refId: f, title: f, sub: '视频模板', date: new Date().toLocaleString() }
    : f)

const seedReports = () => [
  { ...buildAgricultureReport({ area: '青岛市崂山区', industry: '种植业' }), id: 1001, type: '农业分析', date: '示例数据' },
  { ...buildTourismReport({ province: '山东省', city: '青岛市', spot: '青山渔村' }), id: 1002, type: '文旅分析', date: '示例数据' }
]

const seedVideos = () => [
  { id: 1, title: '春日果园 · 特色农产品宣传', type: '模板创作', template: '农产品品牌宣传', kind: '助农', ratio: '9:16', duration: '15 秒', style: '清新自然', prompt: '展示果园风光、采摘过程和产品包装，突出自然、新鲜与产地特色。', status: '已完成', date: '刚刚' },
  { id: 2, title: '山野风光 · 乡村文旅短片', type: '文生视频', kind: '文旅', baseTemplate: '景区形象宣传', ratio: '16:9', duration: '30 秒', style: '电影质感', prompt: '晨雾中的山谷，溪水绕过村落，炊烟升起，夕阳下的梯田', status: '已完成', date: '昨天' }
]

// 旧版共享键没有归属信息，保留原值，不自动绑定到任何账户。
const scope = user => 'account:' + user.id
const storageKey = (user, key) => scope(user) + ':' + key
function profile(user, cleared = false) {
  const load = (key, fallback) => cleared || !user ? fallback : read(storageKey(user, key), fallback)
  const apiConfigs = load('zn_apis', [])
  const activeId = load('zn_active_api', '')
  return {
    user,
    preferences: {
      nickname:'', region:'', avatar:'', maskPhone:true, allowModels:true, showDetails:true,
      work:true, security:true, model:true, ...load('zn_preferences', {})
    },
    notices:load('zn_notices',[]),
    reports: withIds(load('zn_reports', null) ?? seedReports()),
    videos: withIds(load('zn_videos', null) ?? seedVideos()),
    videoApiConfigs: load('zn_video_apis', []), activeVideoApiId: load('zn_active_video_api', ''),
    ttsApiConfigs: load('zn_tts_apis', []), activeTtsApiId: load('zn_active_tts_api', ''),
    apiConfigs,
    activeApiId: apiConfigs.some(a => String(a.id) === String(activeId)) ? activeId : '',
    defaultModel: load('zn_default_model', 'DeepSeek-V4-Pro'),
    favorites: normFavs(load('zn_favorites', []))
  }
}

export const useAppStore = defineStore('app', {
  state: () => ({ ...profile(auth.current()), revision: 0 }),
  getters: {
    displayName: s => s.preferences.nickname || s.user?.nickname || '访客',
    phoneLabel: s => s.preferences.maskPhone ? s.user?.phone?.replace(/^(\d{3})\d{4}/,'$1****') : s.user?.phone,
    unread: s => s.notices.filter(n=>!n.read).length,
    isLoggedIn: s => !!s.user,
    // 当前启用的自定义 API（真正会被调用的那一条）
    activeVideoApi: s => s.preferences.allowModels && s.videoApiConfigs.find(c => String(c.id) === String(s.activeVideoApiId)) || null,
    activeTtsApi: s => s.preferences.allowModels && s.ttsApiConfigs.find(c => String(c.id) === String(s.activeTtsApiId)) || null,
    activeApi: s => s.preferences.allowModels && s.apiConfigs.find(a => String(a.id) === String(s.activeApiId)) || null
  },
  actions: {
    syncExternal() {
      if (this.user) Object.assign(this, profile(this.user))
    },
    updatePreferences(fields) {
      const next = {...this.preferences,...fields}
      this.persist('zn_preferences',next)
      this.preferences=next
    },
    setNotices(items) {
      this.persist('zn_notices',items)
      this.notices=items
    },
    notify(category,title,detail='') {
      if (!this.user || !this.preferences[category]) return
      const item={category,title,detail,time:Date.now(),read:false}
      this.setNotices([item,...this.notices].slice(0,50))
    },
    persist(key, value) { this.persistMany({ [key]: value }) },
    persistMany(fields) {
      if (!this.user) return
      writeBatch(Object.entries(fields).map(([key, value]) => [storageKey(this.user, key), value]))
    },
    async authenticate(mode, input) {
      const result = await auth.authenticate(mode, input)
      if (result.error) return result.error
      if (!result.user) return '未取得登录信息'
      this.$patch({ ...profile(result.user), revision: this.revision + 1 })
      this.notify('security',mode==='register'?'账号已创建':'本机登录成功','可在设置中管理密保和个人资料。')
    },
    logout() {
      auth.logout()
      this.$patch({ ...profile(null), revision: this.revision + 1 })
    },
    clearLocalData() {
      this.persistMany({
        zn_video_apis: undefined, zn_active_video_api: undefined,
        zn_tts_apis: undefined, zn_active_tts_api: undefined,
        zn_apis: undefined, zn_active_api: undefined, zn_default_model: undefined,
        zn_favorites: undefined, zn_notices: undefined, zn_reports: [], zn_videos: []
      })
      this.$patch({ ...profile(this.user, true), preferences:this.preferences, reports: [], videos: [], revision: this.revision + 1 })
    },

    // —— 分析报告 ——
    addReport(report) {
      const rec = { ...report, id: Date.now() }
      this.reports.unshift(rec)
      this.persist('zn_reports', this.reports)
      this.notify('work','分析报告已保存',rec.title || rec.type)
      return rec
    },
    removeReports(ids) {
      const set = new Set(ids)
      this.reports = this.reports.filter(r => !set.has(r.id))
      this.favorites = this.favorites.filter(f => !(f.kind === 'report' && set.has(f.refId)))
      this.persistMany({ zn_reports: this.reports, zn_favorites: this.favorites })
    },

    // —— 视频作品 ——
    addVideo(video) {
      const rec = { ...video, id: Date.now(), date: new Date().toLocaleString() }
      const videos = [rec, ...this.videos]
      // 先落盘再显示成功。空间不足时不淘汰旧作品的原图。
      this.persist('zn_videos', videos)
      this.videos = videos
      this.notify('work','视频作品已保存',rec.title)
      return rec
    },
    removeVideo(id) { this.removeVideos([id]) },
    removeVideos(ids) {
      const set = new Set(ids)
      this.videos = this.videos.filter(v => !set.has(v.id))
      this.favorites = this.favorites.filter(f => !(f.kind === 'video' && set.has(f.refId)))
      this.persistMany({ zn_videos: this.videos, zn_favorites: this.favorites })
    },
    renameVideo(id, title) {
      const v = this.videos.find(x => x.id === id)
      if (!v || !title.trim()) return
      v.title = title.trim()
      const f = this.favorites.find(x => x.key === `video:${id}`)
      if (f) f.title = v.title
      this.persistMany({ zn_videos: this.videos, zn_favorites: this.favorites })
    },

    // —— 收藏 ——  kind: 'report' | 'video' | 'template'
    isFav(kind, refId) { return this.favorites.some(f => f.key === `${kind}:${refId}`) },
    addFav({ kind, refId, title, sub }) {
      const key = `${kind}:${refId}`
      if (this.favorites.some(f => f.key === key)) return
      this.favorites.unshift({ key, kind, refId, title, sub, date: new Date().toLocaleString() })
      this.persist('zn_favorites', this.favorites)
    },
    toggleFav(item) {
      const key = `${item.kind}:${item.refId}`
      if (this.favorites.some(f => f.key === key)) { this.removeFavs([key]); return false }
      this.addFav(item); return true
    },
    removeFavs(keys) {
      const set = new Set(keys)
      this.favorites = this.favorites.filter(f => !set.has(f.key))
      this.persist('zn_favorites', this.favorites)
    },
    // 兼容旧接口
    toggleFavorite(name) { return this.toggleFav({ kind: 'template', refId: name, title: name, sub: '视频模板' }) },

    saveVideoApis() { this.persist('zn_video_apis', this.videoApiConfigs) },
    setActiveVideoApi(id) {
      this.activeVideoApiId = id ? String(id) : ''
      this.persist('zn_active_video_api', this.activeVideoApiId)
    },
    saveTtsApis() { this.persist('zn_tts_apis', this.ttsApiConfigs) },
    setActiveTtsApi(id) {
      this.activeTtsApiId = id ? String(id) : ''
      this.persist('zn_active_tts_api', this.activeTtsApiId)
    },
    saveApis() { this.persist('zn_apis', this.apiConfigs) },
    patchVideo(id, patch) {
      const video = this.videos.find(v => String(v.id) === String(id))
      if (!video || !patch) return
      Object.assign(video, patch)
      this.saveVideos()
    },
    saveVideos() { this.persist('zn_videos', this.videos) },
    setActiveApi(id) { this.activeApiId = id ? String(id) : ''; this.persist('zn_active_api', this.activeApiId) },
    saveDefaultModel(v) { this.defaultModel = v; this.persist('zn_default_model', v) }
  }
})
