<script setup>
import { computed, onMounted, ref } from 'vue'

import AdminDashboardAlert from '../../components/admin/dashboard/AdminDashboardAlert.vue'
import AdminActivityList from '../../components/admin/dashboard/AdminActivityList.vue'
import AdminBarChart from '../../components/admin/dashboard/AdminBarChart.vue'
import AdminDonutChart from '../../components/admin/dashboard/AdminDonutChart.vue'
import AdminInsightCard from '../../components/admin/dashboard/AdminInsightCard.vue'
import AdminLineChart from '../../components/admin/dashboard/AdminLineChart.vue'
import AdminMetricCard from '../../components/admin/dashboard/AdminMetricCard.vue'
import { useToast } from '../../composables/useToast'
import { getAdminDashboardSummary } from '../../services/firestore/admin-dashboard-service'

const PRIMARY_KPI_KEYS = ['users', 'publishedLessons', 'quizAttempts', 'aiToday']
const SECONDARY_KPI_KEYS = ['topics', 'draftLessons', 'runtimeImages', 'warnings']

const METRIC_LABELS = {
  users: 'Người dùng',
  publishedLessons: 'Bài học đã xuất bản',
  quizAttempts: 'Lượt làm quiz',
  aiToday: 'Yêu cầu Hanyu Panda hôm nay',
  topics: 'Chủ đề',
  draftLessons: 'Bài học nháp',
  runtimeImages: 'Ảnh runtime',
  warnings: 'Cảnh báo dữ liệu',
}

const METRIC_DETAILS = {
  users: 'Tổng hồ sơ người dùng',
  publishedLessons: 'Bài học đang hiển thị',
  quizAttempts: 'Tổng lượt làm quiz',
  aiToday: 'Tổng lượt hỏi Hanyu Panda trong ngày',
  topics: 'Tổng chủ đề học',
  draftLessons: 'Cần duyệt hoặc hoàn thiện',
  runtimeImages: 'Ảnh trong RTDB',
  warnings: 'Nguồn dữ liệu cần kiểm tra',
}

const LESSON_STATUS_LABELS = ['Đã xuất bản', 'Bản nháp', 'Đã lưu trữ']
const QUIZ_SCORE_LABELS = ['Dưới 50%', '50-79%', '80-100%']

const toast = useToast()
const isLoading = ref(false)
const dashboardError = ref('')

function createDefaultDashboard() {
  return {
    systemHealth: {
      status: 'healthy',
      label: 'Ổn định',
      message: 'Đang chờ tải dữ liệu dashboard.',
    },
    kpis: [],
    insights: [],
    lessonStatusStats: [],
    completionStats: [],
    quizScoreStats: [],
    aiUsageStats: {
      totalToday: 0,
      failedToday: 0,
      activeUsersToday: 0,
      byAction: [],
      logs: [],
      recentActivity: [],
      productMetrics: { requests: 0, trusted: 0, validAiOutputs: 0 },
    },
    recentActivities: [],
    activityTrend7Days: [],
    errors: [],
  }
}

const dashboard = ref(createDefaultDashboard())

function toPositiveNumber(value) {
  const numberValue = Number(value || 0)
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : 0
}

const warningsMetric = computed(() => ({
  key: 'warnings',
  label: METRIC_LABELS.warnings,
  value: dashboard.value.errors?.length || 0,
  status: dashboard.value.errors?.length ? 'warning' : 'success',
  detail: dashboard.value.errors?.length
    ? METRIC_DETAILS.warnings
    : 'Không có cảnh báo dữ liệu',
}))

const dashboardKpis = computed(() => [
  ...(dashboard.value.kpis || []).map((metric) => ({
    ...metric,
    label: METRIC_LABELS[metric.key] || metric.label,
    detail: METRIC_DETAILS[metric.key] || metric.detail || metric.helper,
  })),
  warningsMetric.value,
])

const metricByKey = computed(() => new Map(dashboardKpis.value.map((metric) => [metric.key, metric])))

function getMetricByKey(key) {
  return metricByKey.value.get(key) || null
}

const primaryKpis = computed(() => PRIMARY_KPI_KEYS.map(getMetricByKey).filter(Boolean))
const secondaryKpis = computed(() => SECONDARY_KPI_KEYS.map(getMetricByKey).filter(Boolean))
const dashboardInsights = computed(() => dashboard.value.insights || [])

const lessonStatusItems = computed(() =>
  (dashboard.value.lessonStatusStats || []).map((item, index) => ({
    ...item,
    label: LESSON_STATUS_LABELS[index] || item.label,
  })),
)

const quizScoreItems = computed(() =>
  (dashboard.value.quizScoreStats || []).map((item, index) => ({
    ...item,
    label: QUIZ_SCORE_LABELS[index] || item.label,
  })),
)

const aiUsageItems = computed(() =>
  (dashboard.value.aiUsageStats?.byAction || []).slice(0, 6).map((item, index) => ({
    ...item,
    id: item.id || item.key || item.action || `ai-usage-${index}`,
    label: item.label && !/^[a-z]+(_[a-z]+)+$/.test(item.label)
      ? item.label
      : 'Hỗ trợ học tập',
    value: Number(item.value || item.count || 0),
  })),
)

const trendPoints = computed(() =>
  dashboard.value.activityTrend7Days ||
  dashboard.value.charts?.activityTrend7Days ||
  [],
)

const activeTrendDays = computed(() =>
  trendPoints.value.filter((point) =>
    ['ai', 'quiz', 'progress'].some((key) => toPositiveNumber(point?.[key]) > 0),
  ).length,
)

const hasEnoughTrendData = computed(() => activeTrendDays.value >= 2)

const recentActivitiesLimited = computed(() =>
  (dashboard.value.recentActivities || []).slice(0, 5),
)

const recentActivityTitle = computed(() => {
  const items = recentActivitiesLimited.value
  const hasNonAiActivity = items.some((item) => item.type && item.type !== 'ai')

  return hasNonAiActivity ? 'Hoạt động gần đây' : 'Hoạt động Hanyu Panda gần đây'
})

const systemHealthClass = computed(() => ({
  'admin-dashboard-health--healthy': dashboard.value.systemHealth?.status === 'healthy',
  'admin-dashboard-health--warning': dashboard.value.systemHealth?.status === 'warning',
  'admin-dashboard-health--error': dashboard.value.systemHealth?.status === 'error',
}))

const lessonDonutCenterValue = computed(() => {
  const total = lessonStatusItems.value.reduce((sum, item) => sum + Number(item.value || 0), 0)
  const published = Number(lessonStatusItems.value[0]?.value || 0)

  if (!total) return '0%'
  return `${Math.round((published / total) * 100)}%`
})

const quizDonutCenterValue = computed(() => {
  const total = quizScoreItems.value.reduce((sum, item) => sum + Number(item.value || 0), 0)
  const highScore = Number(quizScoreItems.value[2]?.value || 0)

  if (!total) return '0%'
  return `${Math.round((highScore / total) * 100)}%`
})

async function loadDashboard() {
  isLoading.value = true
  dashboardError.value = ''

  try {
    const summary = await getAdminDashboardSummary()

    dashboard.value = {
      ...createDefaultDashboard(),
      ...summary,
      systemHealth: {
        ...createDefaultDashboard().systemHealth,
        ...(summary.systemHealth || {}),
      },
      aiUsageStats: {
        ...createDefaultDashboard().aiUsageStats,
        ...(summary.aiUsageStats || {}),
      },
      insights: summary.insights || [],
      errors: summary.errors || [],
      recentActivities: summary.recentActivities || [],
      activityTrend7Days: summary.activityTrend7Days || [],
    }
  } catch (error) {
    dashboardError.value = error?.message || 'Không tải được dữ liệu dashboard.'
    toast.error('Không tải được dashboard', dashboardError.value)
  } finally {
    isLoading.value = false
  }
}

onMounted(loadDashboard)
</script>

<template>
  <section class="admin-page admin-dashboard-overview">
    <section class="admin-dashboard-hero">
      <div class="admin-dashboard-hero__copy">
        <span class="admin-dashboard-hero__eyebrow">Bảng điều khiển</span>
        <h1>Tổng quan HanyuStart AI</h1>
        <p>Theo dõi nhanh nội dung học, quiz, Hanyu Panda và dữ liệu hệ thống.</p>
      </div>

      <div class="admin-dashboard-hero__actions">
        <aside class="admin-dashboard-health" :class="systemHealthClass">
          <span>Trạng thái hệ thống</span>
          <strong>{{ dashboard.systemHealth.label }}</strong>
          <p>{{ dashboard.systemHealth.message }}</p>
        </aside>

        <button
          class="app-button app-button--secondary app-button--md"
          type="button"
          :disabled="isLoading"
          @click="loadDashboard"
        >
          {{ isLoading ? 'Đang tải...' : 'Tải lại' }}
        </button>
      </div>
    </section>

    <p
      v-if="dashboardError"
      class="admin-action-note admin-action-note--error"
      role="alert"
    >
      {{ dashboardError }}
    </p>

    <p v-else-if="isLoading" class="admin-action-note" role="status">
      Đang tải dữ liệu dashboard...
    </p>

    <AdminDashboardAlert :errors="dashboard.errors" />

    <section class="admin-dashboard-primary-kpis" aria-label="Chỉ số chính">
      <AdminMetricCard
        v-for="metric in primaryKpis"
        :key="metric.key"
        :metric="metric"
      />
    </section>

    <section class="admin-dashboard-secondary-kpis" aria-label="Chỉ số phụ">
      <AdminMetricCard
        v-for="metric in secondaryKpis"
        :key="metric.key"
        :metric="metric"
        compact
      />
    </section>

    <section class="admin-dashboard-insight-strip" aria-label="Insight tổng quan">
      <AdminInsightCard
        v-for="insight in dashboardInsights"
        :key="insight.key || insight.label"
        :insight="insight"
      />
    </section>

    <section class="admin-dashboard-analytics-grid" aria-label="Biểu đồ phân tích">
      <AdminDonutChart
        title="Tỷ trọng trạng thái bài học"
        :items="lessonStatusItems"
        :center-value="lessonDonutCenterValue"
        center-label="Đã xuất bản"
        empty-message="Chưa có dữ liệu trạng thái bài học."
      />

      <AdminDonutChart
        title="Tỷ trọng điểm quiz"
        :items="quizScoreItems"
        :center-value="quizDonutCenterValue"
        center-label="80-100%"
        empty-message="Chưa có dữ liệu quiz."
      />

      <AdminBarChart
        title="Phân bổ hoàn thành"
        :items="dashboard.completionStats"
        empty-message="Chưa có dữ liệu tiến độ học tập."
      />

      <AdminBarChart
        title="Yêu cầu Hanyu Panda hôm nay"
        :items="aiUsageItems"
        empty-message="Chưa có log Hanyu Panda để hiển thị."
      />
    </section>

    <section class="admin-dashboard-bottom-grid" aria-label="Xu hướng và hoạt động gần đây">
      <AdminLineChart
        v-if="hasEnoughTrendData"
        title="Hoạt động 7 ngày gần nhất"
        :points="trendPoints"
        :series="[
          { key: 'ai', label: 'Yêu cầu Panda' },
          { key: 'quiz', label: 'Lượt quiz' },
          { key: 'progress', label: 'Tiến độ học' },
        ]"
        empty-message="Chưa có nhiều dữ liệu xu hướng."
      />

      <section v-else class="admin-dashboard-panel admin-trend-empty-panel">
        <div class="admin-dashboard-panel__head">
          <h2>Hoạt động 7 ngày gần nhất</h2>
        </div>

        <p class="admin-dashboard-empty-hint">
          Chưa đủ dữ liệu xu hướng. Biểu đồ sẽ hiển thị khi có hoạt động trong nhiều ngày.
        </p>
      </section>

      <AdminActivityList
        :title="recentActivityTitle"
        :items="recentActivitiesLimited"
      />
    </section>
  </section>
</template>
