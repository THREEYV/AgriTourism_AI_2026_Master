<script setup>
// 「行业分析 / 视频制作」二级导航（助农 / 文旅共用）
// 性能：视频制作面板很重（模板网格 + 样片播放器）。以前第一次点进去才创建，会卡一下；
// 现在页面空闲时就在后台提前创建好（隐藏状态），切换只是显示/隐藏，并用纯 CSS 动画过渡（不触发强制重排）。
// 两个面板都保留状态：切回来时已填的内容、正在生成的任务都不会丢。
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { Sparkles, Clapperboard } from 'lucide-vue-next'
const active = defineModel({ type: String, default: 'analysis' })
const videoReady = ref(active.value === 'video')
let idleId = null
const idle = window.requestIdleCallback || (cb => setTimeout(cb, 600))
const cancelIdle = window.cancelIdleCallback || clearTimeout
onMounted(() => { if (!videoReady.value) idleId = idle(() => { videoReady.value = true }, { timeout: 2500 }) })
onBeforeUnmount(() => { if (idleId != null) cancelIdle(idleId) })
watch(active, v => { if (v === 'video') videoReady.value = true })
</script>
<template>
  <div class="mode-tabs main-tabs">
    <button :class="{ active: active === 'analysis' }" @click="active = 'analysis'"><Sparkles :size="17"/>行业分析</button>
    <button :class="{ active: active === 'video' }" @click="active = 'video'"><Clapperboard :size="17"/>视频制作</button>
  </div>
  <div v-show="active === 'analysis'" class="tab-pane"><slot name="analysis"/></div>
  <div v-if="videoReady" v-show="active === 'video'" class="tab-pane"><slot name="video"/></div>
</template>
<style scoped>
/* display 从 none 变为可见时 CSS 动画会自动重播，效果同原来的 fade-slide，但没有 JS 测量布局的开销 */
.tab-pane { animation: tab-in .28s cubic-bezier(.2, .8, .2, 1) both; }
@keyframes tab-in { from { opacity: 0; transform: translateY(10px); } }
</style>
