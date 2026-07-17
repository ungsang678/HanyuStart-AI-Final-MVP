<script setup>
import { Activity, CircleCheckBig, FileCheck2, TimerReset } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminMonitoringActivity from '../../components/admin/monitoring/AdminMonitoringActivity.vue'
import AdminMonitoringAlerts from '../../components/admin/monitoring/AdminMonitoringAlerts.vue'
import AdminMonitoringFunnel from '../../components/admin/monitoring/AdminMonitoringFunnel.vue'
import AdminMonitoringOverview from '../../components/admin/monitoring/AdminMonitoringOverview.vue'
import AdminMonitoringProviderPanel from '../../components/admin/monitoring/AdminMonitoringProviderPanel.vue'
import AdminMonitoringSourcePanel from '../../components/admin/monitoring/AdminMonitoringSourcePanel.vue'
import { useClientPagination } from '../../composables/useClientPagination'
import { useToast } from '../../composables/useToast'
import {
  getAdminAiUsageSummary,
  normalizeAiUsageError,
} from '../../services/ai/ai-usage-service'
import {
  PANDA_MONITORING_ENVIRONMENTS,
  PANDA_MONITORING_TIME_SCOPES,
} from '../../services/ai/hanyu-panda/admin-panda-monitoring-service'

import '../../styles/admin-panda-monitoring.css'

const numberFormatter = new Intl.NumberFormat('vi-VN')

const toast = useToast()
const isLoading = ref(false)
const errorMessage = ref('')
const timeScope = ref(PANDA_MONITORING_TIME_SCOPES.TODAY)
const configuredEnvironment = String(
  import.meta.env.VITE_MONITORING_ENVIRONMENT || '',
)
  .trim()
  .toLowerCase()

const runtimeEnvironmentOptions = new Set([
  PANDA_MONITORING_ENVIRONMENTS.DEVELOPMENT,
  PANDA_MONITORING_ENVIRONMENTS.PREVIEW,
  PANDA_MONITORING_ENVIRONMENTS.PRODUCTION,
])

const runtimeEnvironment = runtimeEnvironmentOptions.has(configuredEnvironment)
  ? configuredEnvironment
  : import.meta.env.DEV
    ? PANDA_MONITORING_ENVIRONMENTS.DEVELOPMENT
    : PANDA_MONITORING_ENVIRONMENTS.PRODUCTION

const environmentLabel = computed(() => formatEnvironment(runtimeEnvironment))

let activeLoadSequence = 0

function createEmptySummary() {
  return {
    environment: runtimeEnvironment,
    engine: 'hanyu_panda',
    timeScope: PANDA_MONITORING_TIME_SCOPES.TODAY,
    timeScopeLabel: 'Hôm nay',
    productMetrics: {
      requests: 0,
      activeUsers: 0,
      successRate: 0,
      fallback: 0,
      openKnowledgeGaps: 0,
      pendingDrafts: 0,
      trusted: 0,
      external: 0,
      clarification: 0,
      reviewRequired: 0,
      validAiOutputs: 0,
      draftCreated: 0,
      draftPersistenceFailed: 0,
      draftPersistenceSkipped: 0,
      legacyRecords: 0,
      rejectedSemantic: 0,
      cacheHits: 0,
      cacheHitRate: 0,
      timeout: 0,
      rateLimited: 0,
    },
    sourceDistribution: [],
    providerMetrics: {
      externalCalls: 0,
      logicalRequests: 0,
      modelAttempts: 0,
      retries: 0,
      validOutputs: 0,
      reviewRequiredOutputs: 0,
      clarificationCount: 0,
      rejectedOutputs: 0,
      draftCreated: 0,
      draftPersistenceFailed: 0,
      draftPersistenceSkipped: 0,
      legacyExternalRecords: 0,
      truncatedAfterRetry: 0,
      timeout: 0,
      rateLimited: 0,
      averageLatencyMs: 0,
      p50LatencyMs: 0,
      p95LatencyMs: 0,
      modelP50Ms: 0,
      modelP95Ms: 0,
      validationP50Ms: 0,
      validationP95Ms: 0,
      byProviderModel: [],
    },
    qualityFunnel: [],
    recentActivity: [],
    knowledgeGaps: {
      openCount: 0,
      fromLogs: 0,
      rows: [],
    },
    logs: [],
  }
}

const summary = ref(createEmptySummary())

const timeScopeOptions = [
  { value: PANDA_MONITORING_TIME_SCOPES.TODAY, label: 'Hôm nay' },
  { value: PANDA_MONITORING_TIME_SCOPES.SEVEN_DAYS, label: '7 ngày' },
  { value: PANDA_MONITORING_TIME_SCOPES.THIRTY_DAYS, label: '30 ngày' },
  { value: PANDA_MONITORING_TIME_SCOPES.ALL_TIME, label: 'Toàn thời gian' },
]

const metrics = computed(() => summary.value.productMetrics || createEmptySummary().productMetrics)
const providerMetrics = computed(() => summary.value.providerMetrics || createEmptySummary().providerMetrics)
const recentRows = computed(() => summary.value.recentActivity || [])
const providerRows = computed(() => providerMetrics.value.byProviderModel || [])
const hasAnyData = computed(() => {
  return (summary.value.logs || []).length > 0 || metrics.value.requests > 0
})

const validAiRate = computed(() => calculatePercent(
  metrics.value.validAiOutputs,
  metrics.value.external,
))

const draftAttemptCount = computed(() => {
  return Number(metrics.value.draftCreated || 0)
    + Number(metrics.value.draftPersistenceFailed || 0)
    + Number(metrics.value.draftPersistenceSkipped || 0)
})

const draftPersistenceRate = computed(() => calculatePercent(
  metrics.value.draftCreated,
  draftAttemptCount.value,
))

const healthState = computed(() => {
  const timeout = Number(metrics.value.timeout || 0)
  const rateLimited = Number(metrics.value.rateLimited || 0)
  const draftFailed = Number(metrics.value.draftPersistenceFailed || 0)
  const rejected = Number(metrics.value.rejectedSemantic || 0)
  const knowledgeGaps = Number(
    summary.value.knowledgeGaps?.openCount
      ?? metrics.value.openKnowledgeGaps
      ?? 0,
  )

  const criticalReasons = []

  if (timeout > 0) {
    criticalReasons.push(`${formatNumber(timeout)} request timeout`)
  }

  if (rateLimited > 0) {
    criticalReasons.push(`${formatNumber(rateLimited)} request bị giới hạn tốc độ`)
  }

  if (criticalReasons.length > 0) {
    return {
      tone: 'danger',
      label: 'Cần xử lý',
      detail: criticalReasons.join(' · '),
    }
  }

  const warningReasons = []

  if (draftFailed > 0) {
    warningReasons.push(`${formatNumber(draftFailed)} lần lưu bản nháp thất bại`)
  }

  if (rejected > 0) {
    warningReasons.push(`${formatNumber(rejected)} output bị từ chối`)
  }

  if (knowledgeGaps > 0) {
    warningReasons.push(`${formatNumber(knowledgeGaps)} khoảng trống kiến thức`)
  }

  if (warningReasons.length > 0) {
    return {
      tone: 'warning',
      label: 'Cần theo dõi',
      detail: warningReasons.join(' · '),
    }
  }

  return {
    tone: 'success',
    label: 'Ổn định',
    detail: `Không ghi nhận lỗi trong phạm vi ${String(summary.value.timeScopeLabel || 'đã chọn').toLowerCase()}.`,
  }
})

const overviewCards = computed(() => [
  {
    key: 'requests',
    label: `Tổng yêu cầu · ${summary.value.timeScopeLabel}`,
    value: formatNumber(metrics.value.requests),
    detail: `Môi trường ${environmentLabel.value}`,
    tone: 'primary',
    icon: Activity,
  },
  {
    key: 'valid-ai-rate',
    label: 'Tỷ lệ AI hợp lệ',
    value: `${validAiRate.value}%`,
    detail: `${formatNumber(metrics.value.validAiOutputs)} / ${formatNumber(metrics.value.external)} yêu cầu External AI`,
    tone: validAiRate.value >= 80 ? 'success' : validAiRate.value >= 50 ? 'warning' : 'danger',
    icon: CircleCheckBig,
  },
  {
    key: 'draft-rate',
    label: 'Tỷ lệ lưu bản nháp',
    value: draftAttemptCount.value ? `${draftPersistenceRate.value}%` : '—',
    detail: draftAttemptCount.value
      ? `${formatNumber(metrics.value.draftCreated)} thành công / ${formatNumber(draftAttemptCount.value)} lần thử`
      : 'Chưa có lần thử lưu bản nháp',
    tone: draftAttemptCount.value === 0
      ? 'neutral'
      : draftPersistenceRate.value >= 80
        ? 'success'
        : draftPersistenceRate.value >= 50
          ? 'warning'
          : 'danger',
    icon: FileCheck2,
  },
  {
    key: 'p95',
    label: 'Độ trễ P95',
    value: formatDuration(providerMetrics.value.p95LatencyMs),
    detail: 'Mục tiêu vận hành dưới 10 giây',
    tone: providerMetrics.value.p95LatencyMs > 10_000
      ? 'danger'
      : providerMetrics.value.p95LatencyMs > 7_000
        ? 'warning'
        : 'success',
    icon: TimerReset,
  },
])

const secondaryMetrics = computed(() => [
  {
    key: 'trusted',
    label: 'Nguồn tin cậy',
    value: formatNumber(metrics.value.trusted),
  },
  {
    key: 'external',
    label: 'External AI',
    value: formatNumber(metrics.value.external),
  },
  {
    key: 'review',
    label: 'Cần kiểm duyệt',
    value: formatNumber(metrics.value.reviewRequired),
  },
  {
    key: 'clarify',
    label: 'Cần làm rõ',
    value: formatNumber(metrics.value.clarification),
  },
  {
    key: 'cache',
    label: 'Cache hit',
    value: `${metrics.value.cacheHitRate || 0}%`,
  },
  {
    key: 'legacy',
    label: 'Dữ liệu legacy',
    value: formatNumber(metrics.value.legacyRecords),
  },
])

const alertItems = computed(() => {
  const items = []

  pushAlert(items, {
    key: 'draft-failed',
    count: metrics.value.draftPersistenceFailed,
    label: 'Lưu bản nháp thất bại',
    detail: 'Learner vẫn nhận kết quả nhưng Firestore chưa lưu được draft.',
    tone: 'danger',
  })

  pushAlert(items, {
    key: 'draft-skipped',
    count: metrics.value.draftPersistenceSkipped,
    label: 'Bỏ qua lưu bản nháp',
    detail: 'Request không còn đủ ngân sách thời gian để ghi Firestore.',
    tone: 'warning',
  })

  pushAlert(items, {
    key: 'rejected',
    count: metrics.value.rejectedSemantic,
    label: 'Output bị từ chối',
    detail: 'Chỉ tính các lỗi semantic hard reject.',
    tone: 'danger',
  })

  pushAlert(items, {
    key: 'knowledge-gap',
    count: summary.value.knowledgeGaps?.openCount,
    label: 'Khoảng trống kiến thức',
    detail: 'Knowledge gap đang mở và có liên kết với log.',
    tone: 'warning',
  })

  pushAlert(items, {
    key: 'timeout',
    count: metrics.value.timeout,
    label: 'Request timeout',
    detail: 'Cần kiểm tra độ trễ model hoặc mạng.',
    tone: 'danger',
  })

  pushAlert(items, {
    key: 'rate-limited',
    count: metrics.value.rateLimited,
    label: 'Bị giới hạn tốc độ',
    detail: 'Có request vượt giới hạn tần suất.',
    tone: 'warning',
  })

  return items
})

const sourceRows = computed(() => {
  const rows = (summary.value.sourceDistribution || []).filter((row) => row.count > 0)
  const total = rows.reduce((sum, row) => sum + Number(row.count || 0), 0)

  return rows.map((row) => ({
    ...row,
    percentage: calculatePercent(row.count, total),
  }))
})

const qualityFunnelRows = computed(() => {
  const rows = summary.value.qualityFunnel || []
  const externalTotal = Number(rows[0]?.count || 0)

  return rows.map((row, index) => {
    const previousCount = Number(rows[index - 1]?.count || 0)
    const count = Number(row.count || 0)

    return {
      ...row,
      count,
      overallRate: calculatePercent(count, externalTotal),
      conversionRate: index === 0 ? 100 : calculatePercent(count, previousCount),
    }
  })
})

const {
  currentPage,
  pageSize,
  pageCount,
  totalItems,
  paginatedItems,
  setPage,
  resetPage,
} = useClientPagination(recentRows, { pageSize: 10 })

watch(timeScope, () => {
  resetPage()
  loadAiUsage()
})

function calculatePercent(part, total) {
  const safePart = Number(part || 0)
  const safeTotal = Number(total || 0)

  if (!safeTotal) return 0
  return Math.round((safePart / safeTotal) * 100)
}

function pushAlert(target, item) {
  const count = Number(item.count || 0)
  if (count <= 0) return
  target.push({ ...item, count })
}

function formatNumber(value) {
  return numberFormatter.format(Number(value || 0))
}

function formatDuration(value) {
  const milliseconds = Number(value || 0)
  if (!milliseconds) return '—'
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`
  return `${(milliseconds / 1000).toFixed(milliseconds >= 10_000 ? 0 : 1)} giây`
}

function formatEnvironment(value) {
  const labels = {
    [PANDA_MONITORING_ENVIRONMENTS.DEVELOPMENT]: 'Development',
    [PANDA_MONITORING_ENVIRONMENTS.PREVIEW]: 'Preview',
    [PANDA_MONITORING_ENVIRONMENTS.PRODUCTION]: 'Production',
    [PANDA_MONITORING_ENVIRONMENTS.LEGACY_UNKNOWN]: 'Legacy / chưa xác định',
  }

  return labels[value] || 'Không xác định'
}

async function loadAiUsage() {
  const requestSequence = ++activeLoadSequence

  isLoading.value = true
  errorMessage.value = ''

  try {
    const result = await getAdminAiUsageSummary({
      limitCount: 1000,
      environment: runtimeEnvironment,
      engine: 'hanyu_panda',
      timeScope: timeScope.value,
    })

    if (requestSequence !== activeLoadSequence) return
    summary.value = result || createEmptySummary()
  } catch (error) {
    if (requestSequence !== activeLoadSequence) return

    errorMessage.value = normalizeAiUsageError(error)
    toast.error(
      'Không cập nhật được giám sát Hanyu Panda',
      hasAnyData.value
        ? 'Trang vẫn giữ số liệu gần nhất. Hãy thử tải lại sau.'
        : errorMessage.value,
    )
  } finally {
    if (requestSequence === activeLoadSequence) {
      isLoading.value = false
    }
  }
}

onMounted(loadAiUsage)
</script>

<template>
  <section
    class="admin-page admin-panda-monitoring"
    data-testid="admin-monitoring-view"
  >
    <AdminPageHeader
      title="Giám sát Hanyu Panda"
      description="Theo dõi chất lượng phản hồi, hiệu năng AI, trạng thái lưu bản nháp và các lỗi cần xử lý."
    >
      <template #actions>
        <div class="admin-panda-monitoring__actions">
          <div class="admin-panda-monitoring__environment">
            <span class="admin-panda-monitoring__control-label">Môi trường</span>
            <span
              class="admin-panda-monitoring__environment-badge"
              :data-environment="runtimeEnvironment"
              data-testid="monitoring-runtime-environment"
              :title="`Dữ liệu được tự động giới hạn theo môi trường ${environmentLabel}`"
            >
              <span class="admin-panda-monitoring__environment-dot" aria-hidden="true" />
              {{ environmentLabel }}
            </span>
          </div>
          <label class="admin-panda-monitoring__filter">
            <span class="admin-panda-monitoring__filter-label">
              Thời gian
            </span>

            <span class="admin-panda-monitoring__time-control">
              <select
                v-model="timeScope"
                class="admin-panda-monitoring__time-select"
                aria-label="Chọn phạm vi thời gian giám sát Hanyu Panda"
                :disabled="isLoading"
              >
                <option
                  v-for="option in timeScopeOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>

              <svg
                class="admin-panda-monitoring__time-icon"
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M6 8L10 12L14 8"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </span>
          </label>

          <button
            class="app-button app-button--secondary app-button--md"
            type="button"
            :disabled="isLoading"
            @click="loadAiUsage"
          >
            {{ isLoading ? 'Đang tải...' : 'Tải lại' }}
          </button>
        </div>
      </template>
    </AdminPageHeader>

    <section
      v-if="errorMessage"
      class="admin-monitoring-state admin-monitoring-state--error"
      role="alert"
      data-testid="monitoring-error"
    >
      <div>
        <strong>{{ hasAnyData ? 'Không cập nhật được số liệu mới' : 'Không tải được dữ liệu giám sát' }}</strong>
        <p>{{ errorMessage }}</p>
        <small v-if="hasAnyData">Trang vẫn giữ số liệu gần nhất đang hiển thị.</small>
      </div>
      <button
        class="app-button app-button--secondary app-button--md"
        type="button"
        @click="loadAiUsage"
      >
        Thử tải lại
      </button>
    </section>

    <section
      v-if="isLoading && !hasAnyData"
      class="admin-monitoring-skeleton"
      role="status"
      aria-live="polite"
      aria-label="Đang tải giám sát Hanyu Panda"
    >
      <div class="admin-monitoring-skeleton__cards">
        <span v-for="index in 4" :key="index" />
      </div>
      <div class="admin-monitoring-skeleton__panel" />
      <div class="admin-monitoring-skeleton__panel" />
    </section>

    <section
      v-if="!isLoading && !hasAnyData && !errorMessage"
      class="admin-monitoring-state admin-monitoring-state--empty"
      role="status"
    >
      <div>
        <strong>Chưa có dữ liệu trong phạm vi đã chọn</strong>
        <p>
          Hãy thử mở rộng phạm vi thời gian. Dữ liệu demo không được tính
          vào thống kê vận hành.
        </p>
      </div>
    </section>

    <template v-if="hasAnyData">
      <AdminMonitoringOverview
        :health="healthState"
        :cards="overviewCards"
        :secondary-metrics="secondaryMetrics"
      />

      <AdminMonitoringAlerts
        :items="alertItems"
        :health="healthState"
      />

      <div class="admin-panda-monitoring__analysis-grid">
        <AdminMonitoringFunnel :steps="qualityFunnelRows" />
        <AdminMonitoringSourcePanel
          :rows="sourceRows"
          :time-scope-label="summary.timeScopeLabel"
        />
      </div>

      <AdminMonitoringProviderPanel
        :metrics="providerMetrics"
        :provider-rows="providerRows"
      />

      <section
        v-if="summary.knowledgeGaps.openCount > 0 || summary.knowledgeGaps.fromLogs > 0"
        class="admin-monitoring-gap-strip"
        aria-labelledby="knowledge-gap-title"
      >
        <div>
          <p class="admin-monitoring-section-eyebrow">Theo dõi dữ liệu</p>
          <h2 id="knowledge-gap-title">Khoảng trống kiến thức</h2>
          <p>Chỉ tính gap đang mở hoặc log có knowledgeGapId hợp lệ.</p>
        </div>
        <dl>
          <div>
            <dt>Đang mở</dt>
            <dd>{{ summary.knowledgeGaps.openCount }}</dd>
          </div>
          <div>
            <dt>Liên kết từ log</dt>
            <dd>{{ summary.knowledgeGaps.fromLogs }}</dd>
          </div>
        </dl>
      </section>

      <AdminMonitoringActivity
        :rows="paginatedItems"
        :current-page="currentPage"
        :page-count="pageCount"
        :total-items="totalItems"
        :page-size="pageSize"
        @page="setPage"
      />
    </template>
  </section>
</template>
<style>
.admin-panda-monitoring__filter {
  display: grid;
  min-width: 142px;
  gap: 6px;
}

.admin-panda-monitoring__filter-label {
  color: var(--color-text-muted, #667085);
  font-size: 0.75rem;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: 0.01em;
}

.admin-panda-monitoring__time-control {
  position: relative;
  display: block;
  width: 100%;
}

.admin-panda-monitoring__time-select {
  width: 100%;
  height: 42px;

  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;

  border: 1px solid #bfd8f2;
  border-radius: 12px;
  outline: none;

  background: #ffffff;
  padding: 0 40px 0 14px;

  color: var(--color-ink, #16395f);
  font-family: inherit;
  font-size: 0.875rem;
  font-weight: 800;
  line-height: 1;

  cursor: pointer;

  box-shadow:
    0 1px 2px rgba(15, 23, 42, 0.04),
    0 0 0 1px rgba(255, 255, 255, 0.65) inset;

  transition:
    border-color 160ms ease,
    box-shadow 160ms ease,
    background-color 160ms ease,
    transform 160ms ease;
}

.admin-panda-monitoring__time-select:hover:not(:disabled) {
  border-color: #78afe4;
  background-color: #fafdff;
}

.admin-panda-monitoring__time-select:focus {
  border-color: #2776c7;
  background-color: #ffffff;
  box-shadow:
    0 0 0 3px rgba(39, 118, 199, 0.14),
    0 1px 2px rgba(15, 23, 42, 0.05);
}

.admin-panda-monitoring__time-select:active:not(:disabled) {
  transform: translateY(1px);
}

.admin-panda-monitoring__time-select:disabled {
  cursor: not-allowed;
  background-color: #f3f6f9;
  color: #98a2b3;
  opacity: 0.8;
}

.admin-panda-monitoring__time-icon {
  position: absolute;
  top: 50%;
  right: 12px;

  width: 18px;
  height: 18px;

  color: #64748b;
  pointer-events: none;

  transform: translateY(-50%);
  transition:
    color 160ms ease,
    transform 160ms ease;
}

.admin-panda-monitoring__time-control:focus-within
  .admin-panda-monitoring__time-icon {
  color: #1e63b6;
  transform: translateY(-50%) rotate(180deg);
}

/*
 * Trình duyệt chỉ hỗ trợ style option ở mức giới hạn.
 * Dropdown mở ra vẫn có thể dùng giao diện native của Windows/Edge.
 */
.admin-panda-monitoring__time-select option {
  background: #ffffff;
  color: #16395f;
  font-family: inherit;
  font-size: 0.9rem;
  font-weight: 600;
}

@media (max-width: 640px) {
  .admin-panda-monitoring__filter {
    min-width: 0;
    width: 100%;
  }

  .admin-panda-monitoring__time-select {
    width: 100%;
  }
}
</style>
