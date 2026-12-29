<script setup>
import { ref, computed } from 'vue'
import { MapPin, Mountain, Camera, Sparkles, LoaderCircle, Clapperboard } from 'lucide-vue-next'
import { tourismReport } from '../utils/mockAI'
import { tourismTemplates } from '../data/templates'
import VideoCreator from '../components/VideoCreator.vue'
import AnalysisTabs from '../components/AnalysisTabs.vue'
import ReportResult from '../components/ReportResult.vue'
import { useAnalysis } from '../composables/useAnalysis'
const activeTab = ref('analysis') // 'analysis' | 'video'

const head = computed(() => activeTab.value === 'analysis'
  ? { kicker: 'CULTURE & TOURISM', title: 'AI 文旅', desc: '发现地方特色资源，探索农文旅融合发展新思路。', icon: Mountain }
  : { kicker: 'TOURISM VIDEO', title: '文旅宣传视频制作', desc: '为目的地和文旅项目打造精美宣传视频。', icon: Clapperboard })

// 行业分析表单
const form = ref({ province: '山东省', city: '青岛市', spot: '', focus: ['地域文化', '自然资源', '农旅融合'] })
const focuses = ['地域文化', '自然资源', '历史文化', '旅游资源', '农旅融合', '产业发展定位', '旅游品牌建设', '营销推广', '发展规划']
function toggle(v) { form.value.focus = form.value.focus.includes(v) ? form.value.focus.filter(x => x !== v) : [...form.value.focus, v] }
const { store, loading, report, analyze: run, copyReport, faved, favReport } = useAnalysis({ kind: 'tourism', type: '文旅分析', local: tourismReport })
const analyze = () => run(form.value)
</script>
<template>
  <div>
    <div class="page-heading">
      <transition name="fade-slide" mode="out-in">
        <div :key="activeTab"><span class="kicker">{{ head.kicker }}</span><h1>{{ head.title }}</h1><p>{{ head.desc }}</p></div>
      </transition>
      <div class="heading-art orange-art">
        <transition name="pop" mode="out-in"><component :is="head.icon" :key="activeTab" :size="46"/></transition>
      </div>
    </div>

    <!-- 二级导航：行业分析 / 视频制作（视频面板空闲时提前创建，切换不卡顿） -->
    <AnalysisTabs v-model="activeTab">
      <template #analysis>
        <div class="tourism-banner">
          <div><span class="kicker">DESTINATION INSIGHT</span><h2>让每一处风景<br>都有自己的故事</h2><p>从地域文化、自然资源到产业融合，辅助梳理目的地发展方向。</p></div>
          <div class="banner-stamp"><Camera :size="34"/><small>LOCAL<br>STORY</small></div>
        </div>
        <div class="panel form-panel">
          <div class="panel-heading">
            <div><h2>选择目的地</h2><p>先定位地区，再开展文旅分析</p></div>
            <div class="heading-right">
              <span class="pill" :class="{ on: store.activeApi }">{{ store.activeApi ? '真实模型' : '本地演示' }}</span>
              <MapPin :size="22" class="accent-orange"/>
            </div>
          </div>
          <div class="form-grid">
            <label>省份<input v-model="form.province" maxlength="20" placeholder="请选择省份"></label>
            <label>城市 / 县区<input v-model="form.city" maxlength="20" placeholder="请选择城市或县区"></label>
            <label class="full">具体地点<input v-model="form.spot" maxlength="40" placeholder="例如：某某古镇、景区、乡村或特色街区"></label>
          </div>
          <h3 class="small-heading">选择 AI 分析方向</h3>
          <div class="chip-group">
            <button v-for="f in focuses" :key="f" class="choice-chip" :class="{ chosen: form.focus.includes(f) }" @click="toggle(f)">{{ f }}</button>
          </div>
          <button class="btn btn-primary wide" :disabled="loading" @click="analyze"><LoaderCircle v-if="loading" class="spin" :size="18"/><Sparkles v-else :size="18"/>{{ loading ? '正在分析目的地…' : '生成文旅发展建议' }}</button>
          <p class="disclaimer">{{ store.activeApi ? `报告会真实调用 ${store.activeApi.model} 生成，实测通常需要 45–60 秒（视模型与网络情况），期间请勿关闭页面。` : '演示说明：本原型不连接地图或实时文旅数据，报告内容为模拟示例；接入 API 后可用真实模型生成。' }}</p>
        </div>
        <ReportResult :report="report" :faved="faved" kicker="TOURISM REPORT" @copy="copyReport" @fav="favReport"/>
      </template>
      <template #video>
        <VideoCreator :templates="tourismTemplates" accent="orange"/>
      </template>
    </AnalysisTabs>
  </div>
</template>

<style scoped>
.heading-right{display:flex;align-items:center;gap:10px}
.pill.on{background:#e8f2e9;color:#2f6b45;border:1px solid #bfdcc4}
</style>
