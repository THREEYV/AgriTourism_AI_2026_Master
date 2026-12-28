<script setup>
import { ref } from 'vue'
import { auth, cloudEnabled } from '../stores/auth.js'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app'
import { toast } from '../utils/toast'
import { Bell, FileText, Video, Heart, ShoppingBag, Settings, ChevronRight, Sparkles, LogIn } from 'lucide-vue-next'
const store = useAppStore(), router = useRouter()
const items = [
  { name: '我的分析报告', desc: '查看、导出与管理农业和文旅分析记录', icon: FileText, path: '/profile/reports', count: () => store.reports.length },
  { name: '我的视频作品', desc: '播放预览、批量管理已生成的视频', icon: Video, path: '/profile/videos', count: () => store.videos.length },
  { name: '我的收藏', desc: '收藏的报告、作品与模板', icon: Heart, path: '/profile/favorites', count: () => store.favorites.length },
  { name: '会员与订单', desc: '查看订阅和订单信息', icon: ShoppingBag, path: 'membership' },
  { name: '设置', desc: '账户、安全与隐私设置', icon: Settings, path: '/settings' }
]
const editing = ref(false), draft = ref('')
async function editName() {
  const nickname = draft.value
  try {
    const reply = await auth.authenticate('profile',{nickname})
    if (reply.error) return toast(reply.error,'info')
    if (store.user?.id === reply.user.id) store.user.nickname = reply.user.nickname
    editing.value=false
    toast('昵称已同步')
  } catch { toast('同步失败，请稍后重试','info') }
}
function go(path) {
  if (path.startsWith('/')) router.push(path)
  else toast('会员订单为演示页面，暂未接入支付', 'info')
}
</script>
<template>
  <div>
    <div class="page-heading"><div><span class="kicker">PERSONAL CENTER</span><h1>我的</h1><p>管理你的账户、作品与 AI 服务。</p></div></div>
    <div class="profile-card"><div class="profile-avatar"><img v-if="store.preferences.avatar" :src="store.preferences.avatar" alt="个人头像"><span v-else>{{store.displayName.slice(0,1)}}</span></div><div class="profile-info"><h2>{{ store.displayName }}</h2><p>{{ store.phoneLabel }}{{store.preferences.region?' · '+store.preferences.region:''}}</p><button class="message-link" @click="router.push('/settings?section=messages')">
      <Bell :size="15" aria-hidden="true"/>消息通知
      <span v-if="store.unread" class="count" :aria-label="store.unread+' 条未读'">{{store.unread}}</span>
      <ChevronRight :size="16" aria-hidden="true"/>
    </button></div><button v-if="!store.user" class="btn btn-light" @click="router.push('/auth')"><LogIn :size="16"/>登录 / 注册</button><button v-else class="text-btn light-text" @click="store.logout(); router.replace('/auth')">退出</button></div>
    <div v-if="cloudEnabled && store.user">
      <button v-if="!editing" class="text-btn" @click="draft=store.user.nickname; editing=true">修改云账号昵称</button>
      <form v-else @submit.prevent="editName">
        <label>云账号昵称<input v-model="draft" maxlength="24" required></label>
        <button class="btn btn-primary">保存并同步</button>
        <button type="button" class="text-btn" @click="editing=false">取消</button>
      </form>
    </div>
    <div class="stats-grid">
      <button @click="router.push('/profile/reports')"><b>{{ store.reports.length }}</b><small>分析报告</small></button>
      <button @click="router.push('/profile/videos')"><b>{{ store.videos.length }}</b><small>视频作品</small></button>
      <button @click="router.push('/profile/favorites')"><b>{{ store.favorites.length }}</b><small>我的收藏</small></button>
    </div>
    <div class="panel menu-panel"><button v-for="it in items" :key="it.name" class="menu-row" @click="go(it.path)"><div class="menu-icon"><component :is="it.icon" :size="20"/></div><div class="menu-copy"><b>{{ it.name }}</b><small>{{ it.desc }}</small></div><span v-if="it.count" class="menu-count">{{ it.count() }}</span><ChevronRight :size="18" class="muted"/></button></div>
    <div class="profile-promo" @click="router.push('/models')"><div class="promo-icon"><Sparkles :size="22"/></div><div><b>探索 AI 模型服务中心</b><small>官方聚合服务 · 自定义 API</small></div><ChevronRight :size="18"/></div>
  </div>
</template>

<style scoped>
.message-link{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:6px 9px 6px 13px;border:0;border-radius:18px;background:#eff9f1;color:#154e35;font-size:14px;line-height:20px;font-weight:600;white-space:nowrap;cursor:pointer}
.message-link:hover{background:#fff}
.message-link:focus-visible{outline:2px solid white;outline-offset:3px}
.count{border-radius:12px;min-width:20px;padding:0 5px;background:#18613f;color:white;font-size:12px;text-align:center}

.profile-info{min-width:0;overflow-wrap:anywhere}
.profile-card>.text-btn{flex:none}
</style>
