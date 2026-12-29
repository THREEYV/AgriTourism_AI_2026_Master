<script setup>
// 分析报告结果卡片（助农 / 文旅共用）
import { useRouter } from 'vue-router'
import { Copy, Heart, FileText } from 'lucide-vue-next'
defineProps({ report: Object, faved: Boolean, kicker: { type: String, default: 'ANALYSIS REPORT' } })
defineEmits(['copy', 'fav'])
const router = useRouter()
</script>
<template>
  <transition name="fade-slide">
    <div v-if="report" class="panel report-panel">
      <div class="panel-heading">
        <div><span class="kicker">{{ kicker }}</span><h2>{{ report.title }}</h2></div>
        <span class="status">已保存</span>
      </div>
      <p class="report-summary">{{ report.summary }}</p>
      <div v-for="(s, i) in report.sections" :key="s[0]" class="report-section">
        <h3><span>{{ String(i + 1).padStart(2, '0') }}</span>{{ s[0] }}</h3><p>{{ s[1] }}</p>
      </div>
      <div class="report-actions">
        <button class="btn btn-secondary" @click="$emit('copy')"><Copy :size="16"/>复制报告</button>
        <button class="btn btn-secondary" :class="{ faved }" @click="$emit('fav')"><Heart :size="16" :fill="faved ? 'currentColor' : 'none'"/>{{ faved ? '已收藏' : '收藏报告' }}</button>
        <button class="btn btn-primary" @click="router.push('/profile/reports')"><FileText :size="16"/>查看我的报告</button>
      </div>
    </div>
  </transition>
</template>
