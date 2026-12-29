// 助农 / 文旅「行业分析」共用逻辑：调用模型生成报告（失败或未接入时用本地模板）、复制、收藏
import { ref, computed } from 'vue'
import { generateReport } from '../utils/llm'
import { reportToText } from '../utils/mockAI'
import { useAppStore } from '../stores/app'
import { toast } from '../utils/toast'

/** @param {{ kind: 'agri'|'tourism', type: string, local: (form) => Promise<object> }} opt */
export function useAnalysis({ kind, type, local }) {
  const store = useAppStore()
  const loading = ref(false), report = ref(null), error = ref('')

  async function analyze(form) {
    error.value = ''; loading.value = true; report.value = null
    const revision = store.revision
    let model
    const cfg = store.activeApi
    try {
      let r
      if (cfg) {
        try {
          r = await generateReport(cfg, { kind, form })
          if (revision !== store.revision) return
          model = cfg.model
          toast(`报告由 ${cfg.model} 生成，并已保存到「我的分析报告」`)
        } catch (e) {
          toast(`AI 生成失败：${e.message}，已改用本地模板报告`, 'info', 4500)
          r = await local(form)
        }
      } else {
        r = await local(form)
        toast('未接入自定义 API，本次为本地模板报告', 'info', 3200)
      }
      if (revision !== store.revision) return
      report.value = store.addReport({ ...r, type, date: new Date().toLocaleString(), model })
    } catch { error.value = '生成失败，请重试' } finally { loading.value = false }
  }
  async function copyReport() {
    try { await navigator.clipboard.writeText(reportToText(report.value)); toast('报告内容已复制') }
    catch { toast('浏览器不允许访问剪贴板', 'info') }
  }
  const faved = computed(() => report.value && store.isFav('report', report.value.id))
  function favReport() {
    const on = store.toggleFav({ kind: 'report', refId: report.value.id, title: report.value.title, sub: type })
    toast(on ? '已加入我的收藏' : '已取消收藏')
  }
  return { store, loading, report, error, analyze, copyReport, faved, favReport }
}
