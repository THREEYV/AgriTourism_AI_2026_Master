<script setup>
// 真实生成视频上叠加的抖音风格界面层（挂在 video 元素之上）
// 两种模式：
//   chrome=true  → 完整抖音界面（字幕 + 互动栏 + 小黄车 + 账号）
//   chrome=false → 纯净成片（只保留字幕，不显示平台元素）
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { Heart, MessageCircleMore, Star, Forward, Plus, MapPin, Music, ShoppingCart } from 'lucide-vue-next'
import { statsOf, plain } from '../data/templates'

const props = defineProps({
  video: { type: Object, default: () => ({}) },
  meta: { type: Object, default: () => ({}) },
  thumb: { type: String, default: '' },
  // 是否显示完整抖音界面（false = 纯净成片，仅字幕）
  chrome: { type: Boolean, default: true },
  // 视频播放进度（秒）与总时长：字幕按进度切换，整条视频从头到尾都有字幕
  time: { type: Number, default: 0 },
  duration: { type: Number, default: 0 },
  // 画面自带文字（模型烧进去的字）的时间段 [[开始, 结束], ...]：只在这些时间段让位，避免两层字幕；
  // null = 还在检测，先不叠字幕（否则开头几秒会重叠）
  burnedSpans: { type: Array, default: () => [] },
  // 视频原始宽高：横屏视频在竖屏画框里上下留黑边时，字幕放到画面下方的黑边里
  videoW: { type: Number, default: 0 },
  videoH: { type: Number, default: 0 }
})

const stats = computed(() => statsOf(props.video?.title || props.meta?.name || 'paperdata'))
// 右侧互动栏：与本地演示一致 —— 只有「点赞」「收藏」点亮，评论/分享仅展示
const liked = ref(false)
const collected = ref(false)
const burst = ref(false)

const toggleLike = () => {
  liked.value = !liked.value
  if (liked.value) { burst.value = true; setTimeout(() => (burst.value = false), 700) }
}
const toggleCollect = () => { collected.value = !collected.value }

// 数字随交互变化（点赞后 +1）
const numLikes = computed(() => {
  const base = stats.value.likes
  if (!liked.value) return base
  const n = parseFloat(base)
  return base.includes('w') ? `${(n + 0.1).toFixed(1)}w` : String(Math.round(n + 1))
})

// 字幕：纯净成片也显示（字幕属于内容，不是平台元素）
const captions = computed(() => {
  // 视频模型自带口播和字幕的作品：不叠加我们的字幕，只保留一套
  if (props.video?.modelAudio) return []
  const list = props.video?.script?.captions
  if (Array.isArray(list) && list.length) return list.map(c => plain(String(c || '')).trim()).filter(Boolean)
  return []
})

// 字幕切换：有时长时按播放进度把字幕均匀铺满全片（不会出现“后半程没字幕”）；
// 拿不到时长时才退回定时轮播
const tick = ref(0)
let timer = null
const stop = () => { if (timer) { clearInterval(timer); timer = null } }
const start = () => {
  stop()
  if (captions.value.length < 2 || props.duration > 0) return
  timer = setInterval(() => { tick.value++ }, 2600)
}
watch(captions, () => { tick.value = 0; start() }, { immediate: true })
watch(() => props.duration, start)
onBeforeUnmount(stop)
defineExpose({ start, stop })
// 画面自带文字的时间段（前后各留 0.3 秒缓冲）
const PAD = 0.3
const padded = computed(() => (props.burnedSpans || []).map(([a, b]) => [Math.max(0, a - PAD), b + PAD]))
// 横屏视频（画框 9:16，视频上下留黑边）：叠加字幕放进画面下方黑边，永远不压在视频画面上，
// 即使模型偷偷烧了字（检测没识别出来的小字），两层字也不会叠在一起
const subStyle = computed(() => {
  if (!props.videoW || !props.videoH) return null
  const aspect = props.videoW / props.videoH
  const hv = 9 / (16 * aspect)                 // 视频在画框里占的高度比例
  if (hv >= 1) return null
  const below = (1 - hv) / 2                   // 下方黑边占比
  if (below < 0.28) return null                // 黑边太窄（如 1:1）放不下字幕和账号信息，维持默认位置
  return { top: `calc(${((0.5 + hv / 2) * 100).toFixed(2)}% + 10px)`, bottom: 'auto' }
})
// 视频模型自带口播字幕（竖屏）：模型的字幕一般在画面下方 70%–82% 的位置，
// 这时把互动栏整体上移、左下信息只留小黄车 / 账号 / 话题，让出字幕带
const modelSub = computed(() => !!props.video?.modelAudio && !(props.videoW && props.videoH && props.videoW > props.videoH * 1.05))
const burnedNow = computed(() => {
  if (props.burnedSpans === null) return true
  return padded.value.some(([a, b]) => props.time >= a && props.time <= b)
})
// 把全部字幕均匀铺在「没有烧字」的时间上：烧字段让位，但哪一条字幕都不丢
const cleanElapsed = t => {
  let used = 0
  for (const [a, b] of padded.value) {
    if (t <= a) break
    used += Math.min(t, b) - a
  }
  return Math.max(0, t - used)
}
// 配音版：字幕严格按配音时间轴逐句显示（声音说到哪句，字幕就是哪句）
const timeline = computed(() => (Array.isArray(props.video?.voiceTimeline) ? props.video.voiceTimeline.filter(x => x && x.text) : []))
const voicedText = computed(() => {
  const tl = timeline.value
  if (!tl.length) return null
  const hit = tl.find(x => props.time >= x.start && props.time < x.end)
  return hit ? hit.text : ''
})
const index = computed(() => {
  const n = captions.value.length
  if (!n) return 0
  if (props.duration > 0) {
    const total = cleanElapsed(props.duration)
    if (total <= 0.5) return 0
    return Math.min(n - 1, Math.max(0, Math.floor((cleanElapsed(props.time) / total) * n)))
  }
  return tick.value % n
})
const tags = computed(() => {
  const t = props.video?.script?.tags
  const list = Array.isArray(t) ? t.filter(Boolean) : (props.meta?.tags || [])
  return list.length ? list.map(x => `#${x}`).join(' ') : ''
})
const account = computed(() => props.meta?.account || '@乡韵智创')
// 头像：图片加载失败或没有图时，用账号首字做文字头像
const thumbBad = ref(false)
watch(() => props.thumb, () => { thumbBad.value = false })
const avatarChar = computed(() => account.value.replace(/^@/, '').slice(0, 1) || '乡')
const cart = computed(() => props.meta?.cart || null)
const origin = computed(() => {
  const o = props.video?.productOverride
  return o?.origin || props.meta?.loc || ''
})
</script>

<template>
  <div class="dyr" :class="{ 'chrome-off': !chrome, 'model-sub': modelSub }">
    <!-- 字幕：整条水平居中，避开右侧互动栏（每侧留 8% 安全边距） -->
    <transition name="dyr-sub" mode="out-in">
      <div v-if="voicedText !== null ? (voicedText && !burnedNow) : (captions.length && !burnedNow)" :key="voicedText !== null ? voicedText : index" class="dyr-sub" :style="subStyle">{{ voicedText !== null ? voicedText : captions[index] }}</div>
    </transition>

    <!-- 右侧互动栏：仅抖音界面，且全部可点击 -->
    <div v-if="chrome" class="dyr-rail" @click.stop>
      <div class="dyr-avatar">
        <img v-if="thumb && !thumbBad" :src="thumb" alt="" @error="thumbBad = true">
        <span v-else class="dyr-avatar-txt">{{ avatarChar }}</span>
        <i><Plus/></i>
      </div>
      <button class="dyr-act" :class="{ on: liked }" title="点赞" @click="toggleLike">
        <Heart :fill="liked ? '#fe2c55' : '#fff'" stroke="none"/><small>{{ numLikes }}</small>
        <span v-if="burst" class="dyr-burst">❤</span>
      </button>
      <button class="dyr-act" title="评论"><MessageCircleMore fill="#fff" stroke="none"/><small>{{ stats.comments }}</small></button>
      <button class="dyr-act" :class="{ on: collected }" title="收藏" @click="toggleCollect">
        <Star :fill="collected ? '#ffd54a' : '#fff'" stroke="none"/><small>{{ stats.stars }}</small>
      </button>
      <button class="dyr-act" title="分享"><Forward fill="#fff" stroke="none"/><small>{{ stats.shares }}</small></button>
    </div>

    <!-- 左下信息：仅抖音界面 -->
    <div v-if="chrome" class="dyr-info" @click.stop>
      <div v-if="cart && origin" class="dyr-origin"><MapPin :size="11"/>产地直发 · {{ origin }}</div>
      <!-- 抖音小黄车：黄底购物车图标 + 白底商品卡 -->
      <div v-if="cart" class="dyr-cart">
        <span class="cart-ico"><ShoppingCart :size="15"/></span>
        <span class="cart-t">{{ cart.title }}</span>
        <b>¥{{ cart.price }}</b>
      </div>
      <div v-else-if="origin" class="dyr-loc"><MapPin :size="11"/>{{ origin }}</div>
      <b class="dyr-account">{{ account }}</b>
      <p v-if="tags" class="dyr-caption">{{ tags }}</p>
      <div class="dyr-music"><Music :size="12"/><span>{{ meta?.bgm || '原创音乐' }}</span></div>
    </div>
  </div>
</template>

<style scoped>
.dyr { position: absolute; inset: 0; pointer-events: none; z-index: 3; }

/* 纯净成片：字幕往下挪一点，避免压到视频底部控件 */
.dyr.chrome-off .dyr-sub { bottom: 72px; left: 8%; right: 8%; }

.dyr-top { display: none; }

/* 字幕：在左下信息栏上方、水平居中；左右留 16% 避开右侧互动栏 */
.dyr-sub { position: absolute; left: 16%; right: 16%; bottom: 172px; text-align: center; }
.dyr-sub {
  display: inline-block;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.35;
  letter-spacing: 0.5px;
  color: #fff;
  /* 粗体 + 细描边（3px 相对 18px 太粗会糊死笔画，改为 1.2px） */
  -webkit-text-stroke: 1.2px #111;
  paint-order: stroke fill;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
  word-break: break-word;
}
.dyr-sub-enter-active { transition: opacity .18s ease; }
.dyr-sub-leave-active { display: none; }
.dyr-sub-enter-from { opacity: 0; }
.dyr-sub-leave-to { opacity: 0; }

/* 右侧互动栏：按抖音位置下沉，底部与账号行大致齐平 */
.dyr-rail { position: absolute; right: 8px; bottom: 64px; display: flex; flex-direction: column; align-items: center; gap: 12px; pointer-events: auto; }
/* 头像：外层不裁切，让红色关注按钮完整露在圆外；图片自己裁成圆 */
.dyr-avatar { position: relative; width: 40px; height: 40px; margin-bottom: 6px; border-radius: 50%; border: 1.5px solid #fff; background: #2f6b45; box-shadow: 0 1px 4px rgba(0, 0, 0, .3); }
.dyr-avatar img { display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
.dyr-avatar-txt { display: grid; place-items: center; width: 100%; height: 100%; border-radius: 50%; font-size: 16px; font-weight: 700; color: #fff; line-height: 1; }
.dyr-avatar i { position: absolute; left: 50%; bottom: -8px; transform: translateX(-50%); width: 16px; height: 16px; border-radius: 50%; background: #fe2c55; color: #fff; display: grid; place-items: center; }
.dyr-avatar i :deep(svg) { width: 11px; height: 11px; stroke-width: 3; }
.dyr-act {
  position: relative;
  display: flex; flex-direction: column; align-items: center; gap: 3px;
  background: none; border: 0; color: #fff; cursor: pointer;
  pointer-events: auto;   /* 父级 .dyr 是 none，按钮必须显式开启 */
  padding: 2px;
  transition: transform .15s ease;
}
.dyr-act:hover { transform: scale(1.1); }
.dyr-act:active { transform: scale(0.92); }
.dyr-act.on :deep(svg) { filter: drop-shadow(0 0 6px rgba(254, 44, 85, .9)); }
.dyr-act :deep(svg) { width: 28px; height: 28px; filter: drop-shadow(0 1px 3px rgba(0, 0, 0, .5)); }
.dyr-act small { font-size: 10px; line-height: 1.2; color: #fff; text-shadow: 0 1px 3px rgba(0, 0, 0, .6); }
/* 点赞爱心飘出动画 */
.dyr-burst { position: absolute; left: 50%; top: 0; transform: translateX(-50%); font-size: 22px; animation: dyr-burst .7s ease-out forwards; pointer-events: none; }
@keyframes dyr-burst {
  0% { opacity: 1; transform: translate(-50%, 0) scale(.6); }
  100% { opacity: 0; transform: translate(-50%, -34px) scale(1.5); }
}

/* 左下信息栏：贴近底部（抖音真实位置），行距收紧，少占画面 */
.dyr-info {
  position: absolute; left: 12px; right: 64px; bottom: 14px;
  display: flex; flex-direction: column; gap: 5px;
  pointer-events: auto;
}
.dyr-origin { display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; font-size: 10px; line-height: 1.4; color: #e9f2e6; background: rgba(23, 74, 52, .8); border-radius: 4px; padding: 3px 7px; }

/* 小黄车：完全对齐本地演示（douyin.css .dy-cart）—— 白色胶囊卡 + 黄色圆角图标 */
/* 小黄车：缩小放左下角，不挡字幕；白底胶囊卡 + 黄图标 */
.dyr-cart {
  display: flex; align-items: center; gap: 5px;
  width: max-content; max-width: 82%;
  background: rgba(255, 255, 255, 0.94);
  color: #222;
  border-radius: 6px;
  padding: 4px 8px 4px 4px;
  line-height: 1.3;
  text-shadow: none;
  pointer-events: auto;
  align-self: flex-start;
  box-shadow: 0 2px 8px rgba(0, 0, 0, .2);
}
.dyr-cart .cart-ico {
  display: grid; place-items: center;
  width: 20px; height: 20px;
  border-radius: 4px;
  background: #ffc300;
  flex: none;
}
.dyr-cart .cart-ico :deep(svg) { width: 12px; height: 12px; color: #fff; stroke-width: 2.6; }
.dyr-cart .cart-t { font-size: 11px; color: #222; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dyr-cart b { color: #fe2c55; font-size: 12px; font-weight: 800; flex: none; }

.dyr-loc { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; line-height: 1.4; color: #fff; text-shadow: 0 1px 3px rgba(0, 0, 0, .7); }
.dyr-account { font-size: 13px; line-height: 1.4; color: #fff; font-weight: 700; text-shadow: 0 1px 3px rgba(0, 0, 0, .7); }
.dyr-caption { margin: 0; font-size: 11.5px; color: #fff; line-height: 1.6; text-shadow: 0 1px 3px rgba(0, 0, 0, .7); }
.dyr-music { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; line-height: 1.4; color: #fff; text-shadow: 0 1px 3px rgba(0, 0, 0, .7); }

/* 视频模型自带字幕：让出画面下方的字幕带（约 70%–82%） */
.dyr.model-sub .dyr-rail { bottom: 31%; gap: 8px; }
.dyr.model-sub .dyr-origin,
.dyr.model-sub .dyr-loc,
.dyr.model-sub .dyr-music { display: none; }
.dyr.model-sub .dyr-info { gap: 3px; bottom: 10px; }
.dyr.model-sub .dyr-cart { padding: 3px 7px 3px 3px; }
</style>
