<script setup>
import { computed, onMounted, ref, watch } from 'vue'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminPagination from '../../components/admin/AdminPagination.vue'
import AdminStatCard from '../../components/admin/AdminStatCard.vue'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge.vue'
import { useClientPagination } from '../../composables/useClientPagination'
import { useToast } from '../../composables/useToast'
import {
  getAdminAiUsageSummary,
  normalizeAiUsageError,
} from '../../services/ai/ai-usage-service'
import { PANDA_MONITORING_TIME_SCOPES } from '../../services/ai/hanyu-panda/admin-panda-monitoring-service'

const toast = useToast()
const isLoading = ref(false)
const errorMessage = ref('')
const timeScope = ref(PANDA_MONITORING_TIME_SCOPES.TODAY)

const emptySummary = Object.freeze({
  environment: 'production',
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
  },
  sourceDistribution: [],
  providerMetrics: {
    externalCalls: 0,
    validOutputs: 0,
    rejectedOutputs: 0,
    timeout: 0,
    rateLimited: 0,
    averageLatencyMs: 0,
    p95LatencyMs: 0,
    byProviderModel: [],
  },
  qualityFunnel: [],
  recentActivity: [],
  knowledgeGaps: { openCount: 0, fromLogs: 0, rows: [] },
  logs: [],
})

const summary = ref({ ...emptySummary })

const timeScopeOptions = [
  { value: PANDA_MONITORING_TIME_SCOPES.TODAY, label: 'Hôm nay' },
  { value: PANDA_MONITORING_TIME_SCOPES.SEVEN_DAYS, label: '7 ngày' },
  { value: PANDA_MONITORING_TIME_SCOPES.THIRTY_DAYS, label: '30 ngày' },
  { value: PANDA_MONITORING_TIME_SCOPES.ALL_TIME, label: 'Toàn thời gian' },
]

const productCards = computed(() => [
  { label: `Yêu cầu ? ${summary.value.timeScopeLabel}`, value: summary.value.productMetrics.requests, detail: 'Canonical request logs; quota usage không cộng vào product metric.' },
  { label: 'Người dùng hoạt động', value: summary.value.productMetrics.activeUsers, detail: `Environment: ${summary.value.environment}` },
  { label: 'Tỷ lệ trả lời thành công', value: `${summary.value.productMetrics.successRate}%`, detail: 'status = success' },
  { label: 'Fallback', value: summary.value.productMetrics.fallback, detail: 'Câu trả lời giới hạn, không tính là lỗi hệ thống' },
  { label: 'Knowledge gaps chưa xử lý', value: summary.value.productMetrics.openKnowledgeGaps, detail: `Chỉ gap liên kết request trong ${summary.value.timeScopeLabel}` },
  { label: 'Draft chờ duyệt', value: summary.value.productMetrics.pendingDrafts, detail: `Draft liên kết telemetry trong ${summary.value.timeScopeLabel}` },
])

const recentRows = computed(() => summary.value.recentActivity || [])
const sourceRows = computed(() => (summary.value.sourceDistribution || []).filter((row) => row.count > 0))
const providerRows = computed(() => summary.value.providerMetrics?.byProviderModel || [])
const hasAnyData = computed(() => (summary.value.logs || []).length > 0 || summary.value.productMetrics.requests > 0)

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

function formatDateTime(value) {
  if (!value) return 'Chưa có'
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
}

async function loadAiUsage() {
  isLoading.value = true
  errorMessage.value = ''

  try {
    summary.value = await getAdminAiUsageSummary({
      limitCount: 1000,
      environment: 'production',
      engine: 'hanyu_panda',
      timeScope: timeScope.value,
    })
  } catch (error) {
    errorMessage.value = normalizeAiUsageError(error)
    toast.error('Không tải được giám sát Hanyu Panda', errorMessage.value)
  } finally {
    isLoading.value = false
  }
}

onMounted(loadAiUsage)
</script>

<template>
  <section class="admin-page admin-panda-monitoring">
    <AdminPageHeader
      title="Giám sát Hanyu Panda"
      description="Theo dõi yêu cầu học tập, nguồn trả lời, chất lượng phản hồi, lỗi hệ thống và khoảng trống kiến thức của Hanyu Panda."
    >
      <div class="admin-panda-monitoring__actions">
        <label class="admin-panda-monitoring__scope">
          <span>Thời gian</span>
          <select v-model="timeScope" class="admin-select" aria-label="Chọn time scope giám sát Hanyu Panda">
            <option v-for="option in timeScopeOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </label>
        <button class="app-button app-button--secondary app-button--md" type="button" :disabled="isLoading" @click="loadAiUsage">
          {{ isLoading ? 'Đang tải...' : 'Tải lại' }}
        </button>
      </div>
    </AdminPageHeader>

    <p v-if="errorMessage" class="admin-action-note admin-action-note--error" role="alert">{{ errorMessage }}</p>
    <p v-else-if="isLoading" class="admin-action-note" role="status">Đang tải giám sát Hanyu Panda...</p>
    <p v-else-if="!hasAnyData" class="admin-action-note" role="status">
      Chưa có telemetry Hanyu Panda hợp lệ cho production trong scope {{ summary.timeScopeLabel }}. Dữ liệu preview, demo và legacy_unknown không được tính vào production.
    </p>

    <div class="admin-kpi-grid">
      <AdminStatCard
        v-for="card in productCards"
        :key="card.label"
        :label="card.label"
        :value="card.value"
        :detail="card.detail"
      />
    </div>

    <div class="admin-panda-monitoring__grid">
      <section class="admin-panel admin-panda-monitoring__panel">
        <header>
          <h2>Source distribution</h2>
          <p>{{ summary.timeScopeLabel }} · Product = Hanyu Panda</p>
        </header>
        <ul v-if="sourceRows.length" class="admin-panda-monitoring__list">
          <li v-for="row in sourceRows" :key="row.source">
            <span>{{ row.label }}</span>
            <strong>{{ row.count }}</strong>
          </li>
        </ul>
        <p v-else class="ui-note">Chưa có nguồn trả lời hợp lệ trong scope này.</p>
      </section>

      <section class="admin-panel admin-panda-monitoring__panel">
        <header>
          <h2>External provider</h2>
          <p>Provider là Cloudflare Workers AI, không phải product.</p>
        </header>
        <dl class="admin-panda-monitoring__metrics">
          <div><dt>External calls</dt><dd>{{ summary.providerMetrics.externalCalls }}</dd></div>
          <div><dt>Valid outputs</dt><dd>{{ summary.providerMetrics.validOutputs }}</dd></div>
          <div><dt>Rejected outputs</dt><dd>{{ summary.providerMetrics.rejectedOutputs }}</dd></div>
          <div><dt>Timeout</dt><dd>{{ summary.providerMetrics.timeout }}</dd></div>
          <div><dt>Rate limited</dt><dd>{{ summary.providerMetrics.rateLimited }}</dd></div>
          <div><dt>Average latency</dt><dd>{{ summary.providerMetrics.averageLatencyMs }}ms</dd></div>
          <div><dt>P95 latency</dt><dd>{{ summary.providerMetrics.p95LatencyMs }}ms</dd></div>
        </dl>
        <ul v-if="providerRows.length" class="admin-panda-monitoring__list admin-panda-monitoring__list--compact">
          <li v-for="row in providerRows" :key="`${row.provider}-${row.model}`">
            <span>{{ row.provider }} · {{ row.model }}</span>
            <strong>{{ row.count }}</strong>
          </li>
        </ul>
      </section>
    </div>

    <section class="admin-panel admin-panda-monitoring__panel">
      <header>
        <h2>Quality funnel</h2>
        <p>External request → valid output → pending draft → approved → published official → official reuse</p>
      </header>
      <ol class="admin-panda-monitoring__funnel">
        <li v-for="step in summary.qualityFunnel" :key="step.key">
          <span>{{ step.label }}</span>
          <strong>{{ step.count }}</strong>
        </li>
      </ol>
    </section>

    <section class="admin-panel admin-panda-monitoring__panel">
      <header>
        <h2>Knowledge gaps</h2>
        <p>Chỉ tính gap remote open hoặc log có knowledgeGapId hợp lệ.</p>
      </header>
      <dl class="admin-panda-monitoring__metrics admin-panda-monitoring__metrics--narrow">
        <div><dt>Open gaps</dt><dd>{{ summary.knowledgeGaps.openCount }}</dd></div>
        <div><dt>Linked from logs</dt><dd>{{ summary.knowledgeGaps.fromLogs }}</dd></div>
      </dl>
    </section>

    <section class="admin-panel admin-panda-monitoring__panel">
      <header>
        <h2>Recent activity</h2>
        <p>Nhãn theo canonical source/status; fallback không bị gọi là lỗi.</p>
      </header>
      <div v-if="paginatedItems.length" class="admin-panda-monitoring__activity" role="table" aria-label="Hoạt động Hanyu Panda gần đây">
        <div v-for="row in paginatedItems" :key="row.id" class="admin-panda-monitoring__activity-row" role="row">
          <div>
            <strong>{{ row.label }}</strong>
            <span>{{ row.user }} · {{ formatDateTime(row.createdAt) }}</span>
          </div>
          <div class="admin-panda-monitoring__activity-meta">
            <AdminStatusBadge :status="row.status" />
            <span>{{ row.source }}</span>
          </div>
        </div>
      </div>
      <p v-else class="ui-note">Chưa có hoạt động phù hợp bộ lọc.</p>

      <AdminPagination
        :current-page="currentPage"
        :page-count="pageCount"
        :total-items="totalItems"
        :page-size="pageSize"
        @page="setPage"
      />
    </section>
  </section>
</template>

<style scoped>
.admin-panda-monitoring { display: grid; gap: 1.25rem; }
.admin-panda-monitoring__actions { display: flex; flex-wrap: wrap; align-items: end; gap: 0.75rem; justify-content: flex-end; }
.admin-panda-monitoring__scope { display: grid; gap: 0.3rem; color: var(--color-text-muted, #6b7280); font-size: 0.82rem; font-weight: 800; }
.admin-panda-monitoring__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.admin-panda-monitoring__panel { display: grid; gap: 1rem; }
.admin-panda-monitoring__panel header { display: grid; gap: 0.25rem; }
.admin-panda-monitoring__panel h2, .admin-panda-monitoring__panel p { margin: 0; }
.admin-panda-monitoring__panel h2 { color: var(--color-ink); font-size: 1.05rem; }
.admin-panda-monitoring__panel p { color: var(--color-text-muted, #6b7280); line-height: 1.45; }
.admin-panda-monitoring__list, .admin-panda-monitoring__funnel { display: grid; gap: 0.65rem; margin: 0; padding: 0; list-style: none; }
.admin-panda-monitoring__list li, .admin-panda-monitoring__funnel li { display: flex; justify-content: space-between; gap: 1rem; border: 1px solid var(--color-border); border-radius: 0.75rem; background: var(--color-surface-muted, #f8fafc); padding: 0.75rem; }
.admin-panda-monitoring__list span, .admin-panda-monitoring__funnel span { overflow-wrap: anywhere; }
.admin-panda-monitoring__list strong, .admin-panda-monitoring__funnel strong { color: #1E63B6; }
.admin-panda-monitoring__list--compact li { font-size: 0.9rem; }
.admin-panda-monitoring__metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; margin: 0; }
.admin-panda-monitoring__metrics--narrow { grid-template-columns: repeat(2, minmax(0, 180px)); }
.admin-panda-monitoring__metrics div { border: 1px solid var(--color-border); border-radius: 0.75rem; background: var(--color-surface-muted, #f8fafc); padding: 0.75rem; }
.admin-panda-monitoring__metrics dt { color: var(--color-text-muted, #6b7280); font-size: 0.75rem; font-weight: 800; text-transform: uppercase; }
.admin-panda-monitoring__metrics dd { margin: 0.25rem 0 0; color: var(--color-ink); font-size: 1.1rem; font-weight: 900; }
.admin-panda-monitoring__funnel { grid-template-columns: repeat(6, minmax(0, 1fr)); }
.admin-panda-monitoring__funnel li { display: grid; align-content: space-between; min-height: 88px; }
.admin-panda-monitoring__activity { display: grid; gap: 0.6rem; }
.admin-panda-monitoring__activity-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; border: 1px solid var(--color-border); border-radius: 0.8rem; background: rgba(255, 253, 248, 0.96); padding: 0.85rem; }
.admin-panda-monitoring__activity-row > div:first-child { display: grid; gap: 0.25rem; min-width: 0; }
.admin-panda-monitoring__activity-row strong { color: var(--color-ink); }
.admin-panda-monitoring__activity-row span { color: var(--color-text-muted, #6b7280); overflow-wrap: anywhere; }
.admin-panda-monitoring__activity-meta { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: flex-end; }
@media (max-width: 1100px) { .admin-panda-monitoring__funnel { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 820px) { .admin-panda-monitoring__grid, .admin-panda-monitoring__metrics, .admin-panda-monitoring__metrics--narrow, .admin-panda-monitoring__funnel { grid-template-columns: 1fr; } .admin-panda-monitoring__activity-row { align-items: stretch; flex-direction: column; } .admin-panda-monitoring__activity-meta { justify-content: flex-start; } }
</style>