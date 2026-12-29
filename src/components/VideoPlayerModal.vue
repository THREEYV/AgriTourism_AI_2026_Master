<script setup>
// 视频作品播放 / 详情弹窗（左右两栏宽版）
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { Heart, Download, Trash2, Pencil, Check, Clock3, Film, Palette, CalendarDays, Cpu, ChevronDown, ChevronRight, Play, Pause, Volume2, VolumeX } from 'lucide-vue-next'
import AppModal from './AppModal.vue'
import MockPlayer from './MockPlayer.vue'
import RealVideoChrome from './RealVideoChrome.vue'
import { videoView, plain, photo, sceneMsList } from '../data/templates'
import { renderVideo } from '../utils/exportVideo'
import { useAppStore } from '../stores/app'
import { toast } from '../utils/toast'
import { detectVideoText } from '../utils/videoTextDetect'

const props = defineProps({ video: Object })
const emit = defineEmits(['close'])
const store = useAppStore()
const shown = ref(null)
const editing = ref(false), draft = ref('')
// 预览壳 & 导出内容用同一个状态：纯净成片 ↔ 抖音界面 / 带货版
// 首次打开默认「抖音界面」（有花字/字幕/点赞评论/小黄车）；
// 用户切到「纯净成片」后会被记住，下次打开沿用，不再被强制重置。
const exportMode = ref(localStorage.getItem('zn_export_mode') === 'clean' ? 'clean' : 'commerce')
const showChrome = ref(exportMode.value !== 'clean')
// 分镜区默认展开；可折叠，内部独立滚动
const scenesOpen = ref(true)
const setMode = m => {
  exportMode.value = m
  showChrome.value = m !== 'clean'
  try { localStorage.setItem('zn_export_mode', m) } catch {}
}
watch(() => props.video, v => {
  if (v) {
    shown.value = v
    editing.value = false
    // 两种成片都沿用用户上次的选择（默认抖音界面）
    showChrome.value = exportMode.value !== 'clean'
    scenesOpen.value = true
  }
}, { immediate: true })
const view = computed(() => videoView(shown.value || {}))
const sceneMs = computed(() => sceneMsList(view.value.duration, view.value.scenes))
// 真实视频叠层：随播放/暂停启停字幕轮播
const chromeRef = ref(null)

// 视频模型有时会把字烧进画面（还常是乱码），而且往往只烧在某一段。
// 全程抽帧找出「画面自带文字」的时间段：只在这些时间段让位，其余时间照常叠字幕。
// 结果写回作品记录（burnedSpans + 版本号），下次打开直接用；旧版只存了整条 true/false 的记录会重新检测。
const DETECT_VER = 2
const burnedSpans = ref([])
watch(() => shown.value?.id, async () => {
  const v = shown.value
  if (!v?.videoUrl || v.modelAudio) { burnedSpans.value = []; return }   // 自带字幕的作品不叠字幕，无需检测
  if (v.burnedVer === DETECT_VER && Array.isArray(v.burnedSpans)) { burnedSpans.value = v.burnedSpans; return }
  burnedSpans.value = null            // 检测中：先不叠字幕，避免开头几秒两层重叠
  const res = await detectVideoText(v.videoUrl)
  console.info('[字幕检测]', v.title, res)
  if (shown.value?.id !== v.id) return
  burnedSpans.value = res.checked ? res.spans : []
  if (res.checked) store.patchVideo(v.id, { burnedSpans: res.spans, burnedVer: DETECT_VER, burnedText: undefined })
}, { immediate: true })

// —— 真实视频自绘控件：不用原生 controls，避免鼠标悬停时冒出带进度条的黑色控制栏 ——
const realVideo = ref(null)
const playing = ref(false)
const muted = ref(false)
const hoverControls = ref(false)
const cur = ref(0)
const dur = ref(0)
const fmt = s => {
  const n = Math.max(0, Math.floor(Number(s) || 0))
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
}
const togglePlay = () => {
  const v = realVideo.value
  if (!v) return
  if (v.paused) v.play().catch(() => {}); else v.pause()
}
const toggleMute = () => {
  const v = realVideo.value
  if (!v) return
  v.muted = !v.muted
  muted.value = v.muted
}
const onPlay = () => { playing.value = true; chromeRef.value?.start?.() }
const onPause = () => { playing.value = false; chromeRef.value?.stop?.() }
const onTimeUpdate = () => { if (realVideo.value) cur.value = realVideo.value.currentTime }
const vw = ref(0), vh = ref(0)
const onMeta = () => {
  if (!realVideo.value) return
  dur.value = realVideo.value.duration
  vw.value = realVideo.value.videoWidth || 0
  vh.value = realVideo.value.videoHeight || 0
}
const fav = computed(() => shown.value && store.isFav('video', shown.value.id))
// 抖音头像：统一用账号头像（乡村茶园实拍，裁自 samples/tour-rural/1.jpg，CC BY-SA 4.0，署名见 CREDITS.md）
// 不再用产品图/镜头图，避免头像出现香蕉等商品
const avatarImg = '/avatar/xiangyun-tour.jpg'
const sceneThumb = s => (s.still ? (s.img || view.value.image || view.value.cover) : (photo(s.img, true) || view.value.cover))

function toggleFav() {
  const on = store.toggleFav({ kind: 'video', refId: shown.value.id, title: shown.value.title, sub: `${shown.value.type} · ${view.value.ratio}` })
  toast(on ? '已加入我的收藏' : '已取消收藏')
}
function startEdit() { draft.value = shown.value.title; editing.value = true }
function saveEdit() { store.renameVideo(shown.value.id, draft.value); editing.value = false; toast('名称已更新') }
async function download() {
  const u = shown.value?.videoUrl
  // 配音版成片保存在本机（/__local/…），直接存到电脑，不再打开外部浏览器
  if (u && u.startsWith('/__local/') && window.desktop?.saveVideo) {
    try {
      const response = await fetch(u)
      if (!response.ok || !response.headers.get('content-type')?.startsWith('video/')) throw Error('本机配音文件不存在或无法读取')
      const buf = await response.arrayBuffer()
      const base = String(shown.value?.title || '乡韵智创').replace(/[\\/:*?"<>|]/g, '-').slice(0, 40)
      const saved = await window.desktop.saveVideo(buf, `乡韵智创-${base}-配音版.mp4`)
      if (saved) toast(`视频已保存：${saved}`, 'success', 5200)
    } catch (e) { toast(`保存失败：${e?.message || e}`, 'error', 5200) }
    return
  }
  if (u) { window.open(u, '_blank'); return }
  exportLocal()
}

const exporting = ref(false), exportProgress = ref(0), exportPhase = ref(''), exportError = ref('')
let exportAbort = null
async function exportLocal() {
  if (exporting.value) return
  exporting.value = true
  exportProgress.value = 0
  exportPhase.value = '准备'
  exportError.value = ''
  const ac = new AbortController()
  exportAbort = ac
  try {
    const { blob, ext } = await renderVideo(view.value, {
      onProgress: p => { exportProgress.value = p },
      onPhase: p => { exportPhase.value = p },
      signal: ac.signal,
      mode: exportMode.value
    })
    const base = String(shown.value?.title || '乡韵智创').replace(/[\\/:*?"<>|]/g, '-').slice(0, 40)
    const name = `乡韵智创-${base}.${ext}`
    if (window.desktop?.saveVideo) {
      const saved = await window.desktop.saveVideo(await blob.arrayBuffer(), name)
      if (saved) toast(`视频已保存：${saved}`, 'success', 5200)
    } else {
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      toast(`已开始下载 ${name}`, 'success', 4200)
    }
  } catch (e) {
    exportError.value = e?.message || '未知错误'
    toast(`导出失败：${exportError.value}`, 'error', 5200)
  } finally {
    exporting.value = false
    exportAbort = null
  }
}
onBeforeUnmount(() => { exportAbort?.abort(); exportAbort = null })
function remove() {
  if (!window.confirm(`确定删除「${shown.value.title}」吗？`)) return
  store.removeVideo(shown.value.id); toast('作品已删除'); emit('close')
}
</script>
<template>
  <AppModal :open="!!video" title="作品预览" width="860px" @close="emit('close')">
    <div v-if="shown" class="vp-layout">
      <!-- 左：播放器 -->
      <div class="vp-stage">
        <template v-if="shown.videoUrl">
          <div class="vp-real-wrap" @click="togglePlay" @mouseenter="hoverControls = true" @mouseleave="hoverControls = false">
            <video ref="realVideo" class="vp-real" :src="shown.videoUrl" autoplay loop playsinline @play="onPlay" @pause="onPause" @timeupdate="onTimeUpdate" @loadedmetadata="onMeta"></video>
            <!-- 叠层始终渲染：纯净成片只显示字幕，抖音界面显示完整元素 -->
            <RealVideoChrome ref="chromeRef" :video="shown" :meta="view.meta" :thumb="avatarImg" :chrome="showChrome" :time="cur" :duration="dur" :burned-spans="burnedSpans" :video-w="vw" :video-h="vh"/>
            <!-- 自绘控件：隐藏原生控制条（含悬停进度条），只保留播放/音量 -->
            <transition name="fade">
              <div v-if="hoverControls" class="vp-ctrl" @click.stop>
                <button class="vp-cbtn" @click="togglePlay">
                  <Pause v-if="playing" :size="16" fill="currentColor"/>
                  <Play v-else :size="16" fill="currentColor"/>
                </button>
                <span class="vp-ctime">{{ fmt(cur) }} / {{ fmt(dur) }}</span>
                <button class="vp-cbtn" @click="toggleMute">
                  <Volume2 v-if="!muted" :size="16"/>
                  <VolumeX v-else :size="16"/>
                </button>
              </div>
            </transition>
          </div>
          <div class="vp-chrome">
            <button class="chrome-chip" :class="{ on: !showChrome }" @click="setMode('clean')">纯净成片</button>
            <button class="chrome-chip" :class="{ on: showChrome }" @click="setMode('commerce')">抖音界面</button>
          </div>
          <p class="vp-chrome-note">{{ (showChrome ? '已在真实成片上叠加抖音界面（字幕、点赞评论、小黄车）；' : '纯净成片：不显示点赞/小黄车等平台元素；') + (shown.voiceTimeline?.length ? '配音按字幕逐句合成，下载的是带配音的成片。' : '下载的是干净原片。') }}</p>
        </template>
        <template v-else>
          <MockPlayer :key="shown.id" :scenes="view.scenes" :palette="view.palette" :ratio="view.ratio" :image="view.image" :meta="view.meta" :grade="view.style" :scene-ms="sceneMs" badge="演示成片" :max-height="470" :chrome="showChrome"/>
          <div class="vp-chrome">
            <button class="chrome-chip" :class="{ on: !showChrome }" @click="setMode('clean')">纯净成片</button>
            <button class="chrome-chip" :class="{ on: showChrome }" @click="setMode('commerce')">抖音界面</button>
          </div>
          <p class="vp-chrome-note">{{ showChrome ? '预览带评论、点赞、小黄车等平台元素；正式上传请切到「纯净成片」。' : '只保留画面、花字和字幕，上传抖音不会出现重复的评论 / 点赞 / 小黄车。' }}</p>
        </template>
      </div>

      <!-- 右：作品信息（可滚动），分镜再单独滚动收纳 -->
      <div class="vp-info">
        <div class="vp-head">
          <div v-if="!editing" class="vp-title"><h2>{{ shown.title }}</h2><button class="icon-btn sm" title="重命名" @click="startEdit"><Pencil :size="14"/></button></div>
          <div v-else class="vp-title edit"><input v-model="draft" maxlength="40" @keyup.enter="saveEdit"><button class="icon-btn sm" title="保存" @click="saveEdit"><Check :size="14"/></button></div>
          <span class="status">{{ shown.status || '已完成' }}</span>
        </div>

        <div class="vp-info-scroll">
          <ul class="vp-meta">
            <li><Film :size="14"/>{{ shown.type }}<template v-if="shown.template"> · {{ shown.template }}</template></li>
            <li><Clock3 :size="14"/>{{ view.ratio }} · {{ view.duration }}</li>
            <li><Palette :size="14"/>{{ view.style }}</li>
            <li><CalendarDays :size="14"/>{{ shown.date }}</li>
            <li v-if="shown.model"><Cpu :size="14"/>文案模型 · {{ shown.model }}</li>
            <li v-if="shown.videoModel"><Cpu :size="14"/>视频模型 · {{ shown.videoModel }}</li>
          </ul>
          <div v-if="shown.prompt" class="vp-prompt"><small>创意描述</small><p>{{ shown.prompt }}</p></div>

          <div v-if="!shown.videoUrl" class="vp-scenes-block">
            <button class="vp-scenes-toggle" :aria-expanded="scenesOpen" @click="scenesOpen = !scenesOpen">
              <ChevronDown v-if="scenesOpen" :size="14"/><ChevronRight v-else :size="14"/>分镜素材
              <em>{{ view.scenes.length }}</em>
              <span>点击{{ scenesOpen ? '收起' : '展开' }}</span>
            </button>
            <div v-if="scenesOpen" class="vp-scenes-scroll">
              <ol class="vp-scenes"><li v-for="(s, i) in view.scenes" :key="i"><img :src="sceneThumb(s)" alt="" loading="lazy"><span>{{ plain(s.caption) }}</span></li></ol>
            </div>
          </div>
          <p v-else class="vp-drawer-note">该作品由视频模型真实生成，暂无可拆分镜素材。</p>
        </div>

        <div class="vp-info-foot">
          <div v-if="!shown.videoUrl" class="export-mode">
            <span class="em-label">导出内容</span>
            <button class="em-chip" :class="{ on: exportMode === 'clean' }" @click="setMode('clean')">纯净成片（默认）</button>
            <button class="em-chip" :class="{ on: exportMode === 'commerce' }" @click="setMode('commerce')">带货版 · 含小黄车</button>
          </div>
          <div class="vp-actions">
            <button class="btn btn-secondary" :class="{ faved: fav }" @click="toggleFav"><Heart :size="15" :fill="fav ? 'currentColor' : 'none'"/>{{ fav ? '已收藏' : '收藏' }}</button>
            <button class="btn btn-secondary" :disabled="exporting" @click="download"><Download :size="15"/>{{ exporting ? `导出中 ${exportProgress}%` : (shown.videoUrl ? '下载' : '导出视频') }}</button>
            <button class="btn btn-danger" @click="remove"><Trash2 :size="15"/>删除</button>
          </div>
          <p v-if="exporting" class="export-progress">正在渲染「{{ exportMode === 'clean' ? '纯净成片' : '带货版' }}」· {{ exportPhase || '准备' }} {{ exportProgress }}%，时长约 {{ view.duration }}，渲染期间可以继续看预览…</p>
          <p v-else-if="exportError" class="export-progress err">导出失败：{{ exportError }}
            <button class="em-chip retry" @click="exportLocal">重试</button>
          </p>
        </div>
      </div>
    </div>
  </AppModal>
</template>

<style scoped>
.vp-layout {
  display: grid;
  grid-template-columns: minmax(300px, 340px) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}
.vp-stage { min-width: 0; }
.vp-stage :deep(.dy-wrap) { margin: 0 auto; }
.vp-info { min-width: 0; display: flex; flex-direction: column; max-height: 74vh; }
.vp-head { display: flex; align-items: center; gap: 8px; flex: none; }
.vp-head .vp-title { flex: 1; min-width: 0; }
.vp-head .vp-title h2 { margin: 0; font-size: 19px; }
.vp-head .status { margin: 0; flex: none; }

/* 作品信息整体可滚动：内容再多也不撑高弹窗 */
.vp-info-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px 4px 6px 0;
  scrollbar-width: thin;
  scrollbar-color: #cfe0d3 transparent;
}
.vp-info-scroll::-webkit-scrollbar { width: 6px; }
.vp-info-scroll::-webkit-scrollbar-thumb { background: #cfe0d3; border-radius: 3px; }
.vp-info-scroll::-webkit-scrollbar-track { background: transparent; }

/* 分镜：折叠 + 内部独立滚动 */
.vp-scenes-block { margin-top: 14px; }
.vp-scenes-toggle {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: 1px solid #d8e4da;
  background: #fff;
  color: #47705a;
  border-radius: 20px;
  padding: 5px 11px;
  font-size: 11px;
}
.vp-scenes-toggle em { font-style: normal; color: #8fa294; }
.vp-scenes-toggle span { color: #9aaba0; margin-left: 2px; }
.vp-scenes-toggle:hover { background: #eef6ef; border-color: #a7c8ad; }
.vp-scenes-scroll {
  margin-top: 8px;
  max-height: 190px;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 2px 4px 2px 0;
  scrollbar-width: thin;
  scrollbar-color: #cfe0d3 transparent;
}
.vp-scenes-scroll::-webkit-scrollbar { width: 6px; }
.vp-scenes-scroll::-webkit-scrollbar-thumb { background: #cfe0d3; border-radius: 3px; }
.vp-scenes ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
.vp-scenes li { display: flex; align-items: center; gap: 8px; font-size: 11px; color: #4f6356; }
.vp-scenes li img { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; flex: none; background: #e8efe9; }
.vp-scenes li span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 底部操作固定，不随信息滚动 */
.vp-info-foot { flex: none; padding-top: 10px; border-top: 1px solid var(--line); margin-top: 8px; }
.vp-actions { display: flex; gap: 8px; }
.vp-real { width: 100%; max-height: 480px; display: block; border-radius: 14px; background: #000; object-fit: contain; }
/* 真实视频 + 抖音叠层：固定成竖屏手机画框（9:16），和抖音一样——
   横屏 / 方形视频居中、上下留黑边，互动栏、账号、小黄车始终按竖屏位置排布，
   不会因为 16:9 视频只有 200 多像素高而挤成一团、被裁掉。 */
.vp-real-wrap {
  position: relative; display: block; width: min(100%, 292px); aspect-ratio: 9 / 16; margin: 0 auto;
  line-height: 0; cursor: pointer; overflow: hidden; border-radius: 14px; background: #000;
}
.vp-real-wrap .vp-real {
  position: absolute; inset: 0; display: block; width: 100%; height: 100%; max-height: none;
  border-radius: 0; object-fit: contain; background: #000;
}
/* 自绘控件：只在悬停时出现，不含进度条；放顶部，不挡左下信息栏 */
.vp-ctrl {
  position: absolute; left: 0; right: 0; top: 0; z-index: 4;
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px;
  background: linear-gradient(rgba(0, 0, 0, .5), transparent);
  border-radius: 14px 14px 0 0;
  pointer-events: auto;
}
.vp-cbtn { display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: 50%; background: rgba(255, 255, 255, .18); color: #fff; cursor: pointer; }
.vp-cbtn:hover { background: rgba(255, 255, 255, .3); }
.vp-ctime { font-size: 11px; color: #fff; text-shadow: 0 1px 3px rgba(0, 0, 0, .6); font-variant-numeric: tabular-nums; }
.vp-chrome { display: flex; gap: 8px; justify-content: center; margin-top: 12px; }
.chrome-chip { border: 1px solid #d8e4da; background: #fff; color: #4d6155; border-radius: 20px; padding: 6px 14px; font-size: 11px; }
.chrome-chip.on { background: #eaf3eb; border-color: #a7c8ad; color: #2f6b45; font-weight: 600; }
.vp-chrome-note { margin: 8px 2px 0; font-size: 10px; line-height: 1.7; color: #94a097; text-align: center; }
.export-progress { margin: 8px 0 0; font-size: 10px; color: #8b9a91; }
.export-progress.err { color: #b23b3b; line-height: 1.8; }
.export-progress .retry { margin-left: 6px; padding: 3px 10px; font-size: 10px; }
.export-mode { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 0 0 10px; font-size: 11px; color: #7d9084; }
.em-label { color: #93a096; }
.em-chip { border: 1px solid #d8e4da; background: #fff; color: #4d6155; border-radius: 20px; padding: 6px 12px; font-size: 11px; }
.em-chip.on { background: #eaf3eb; border-color: #a7c8ad; color: #2f6b45; font-weight: 600; }
.vp-drawer-note { font-size: 11px; color: #98a39b; line-height: 1.7; }

@media (max-width: 760px) {
  .vp-layout { grid-template-columns: 1fr; }
  .vp-info { max-height: none; }
}
</style>
