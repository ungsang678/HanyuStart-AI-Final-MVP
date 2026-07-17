<script setup>
import { computed } from 'vue'

const props = defineProps({
  metrics: {
    type: Object,
    required: true,
  },
  providerRows: {
    type: Array,
    default: () => [],
  },
})

const qualityMetrics = computed(() => [
  { key: 'valid', label: 'Kết quả hợp lệ', value: props.metrics.validOutputs || 0, tone: 'success' },
  { key: 'review', label: 'Cần kiểm duyệt', value: props.metrics.reviewRequiredOutputs || 0, tone: 'warning' },
  { key: 'clarify', label: 'Cần làm rõ', value: props.metrics.clarificationCount || 0, tone: 'neutral' },
  { key: 'rejected', label: 'Bị từ chối', value: props.metrics.rejectedOutputs || 0, tone: 'danger' },
])

const workflowMetrics = computed(() => [
  { key: 'draft-created', label: 'Draft đã tạo', value: props.metrics.draftCreated || 0, tone: 'success' },
  { key: 'draft-failed', label: 'Lưu draft thất bại', value: props.metrics.draftPersistenceFailed || 0, tone: 'danger' },
  { key: 'draft-skipped', label: 'Bỏ qua lưu draft', value: props.metrics.draftPersistenceSkipped || 0, tone: 'warning' },
  { key: 'legacy', label: 'Bản ghi legacy', value: props.metrics.legacyExternalRecords || 0, tone: 'neutral' },
])

const reliabilityMetrics = computed(() => [
  { key: 'timeout', label: 'Timeout', value: props.metrics.timeout || 0 },
  { key: 'rate-limit', label: 'Rate limited', value: props.metrics.rateLimited || 0 },
  { key: 'retry', label: 'Retry', value: props.metrics.retries || 0 },
  { key: 'truncated', label: 'Truncated sau retry', value: props.metrics.truncatedAfterRetry || 0 },
])

function formatDuration(value) {
  const milliseconds = Number(value || 0)
  if (!milliseconds) return '0 ms'
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`
  return `${(milliseconds / 1000).toFixed(milliseconds >= 10_000 ? 0 : 1)} giây`
}
</script>

<template>
  <section class="admin-monitoring-panel admin-monitoring-provider" aria-labelledby="provider-title">
    <header class="admin-monitoring-panel__header admin-monitoring-provider__header">
      <div>
        <p class="admin-monitoring-section-eyebrow">Nhà cung cấp AI</p>
        <h2 id="provider-title">Cloudflare Workers AI</h2>
      </div>
      <div class="admin-monitoring-provider__headline">
        <span>External calls</span>
        <strong>{{ metrics.externalCalls || 0 }}</strong>
      </div>
    </header>

    <div class="admin-monitoring-provider__groups">
      <section aria-labelledby="provider-quality-title">
        <h3 id="provider-quality-title">Chất lượng kết quả</h3>
        <dl class="admin-monitoring-provider__metric-grid">
          <div
            v-for="metric in qualityMetrics"
            :key="metric.key"
            :class="`admin-monitoring-provider__metric--${metric.tone}`"
          >
            <dt>{{ metric.label }}</dt>
            <dd>{{ metric.value }}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="provider-workflow-title">
        <h3 id="provider-workflow-title">Workflow bản nháp</h3>
        <dl class="admin-monitoring-provider__metric-grid">
          <div
            v-for="metric in workflowMetrics"
            :key="metric.key"
            :class="`admin-monitoring-provider__metric--${metric.tone}`"
          >
            <dt>{{ metric.label }}</dt>
            <dd>{{ metric.value }}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="provider-performance-title">
        <h3 id="provider-performance-title">Hiệu năng</h3>
        <dl class="admin-monitoring-provider__performance">
          <div>
            <dt>Trung bình</dt>
            <dd>{{ formatDuration(metrics.averageLatencyMs) }}</dd>
          </div>
          <div>
            <dt>P50 tổng</dt>
            <dd>{{ formatDuration(metrics.p50LatencyMs) }}</dd>
          </div>
          <div>
            <dt>P95 tổng</dt>
            <dd>{{ formatDuration(metrics.p95LatencyMs) }}</dd>
          </div>
        </dl>
      </section>
    </div>

    <details class="admin-monitoring-provider__details">
      <summary>Xem chi tiết kỹ thuật</summary>

      <div class="admin-monitoring-provider__technical-grid">
        <dl>
          <div>
            <dt>Logical requests</dt>
            <dd>{{ metrics.logicalRequests || 0 }}</dd>
          </div>
          <div>
            <dt>Model attempts</dt>
            <dd>{{ metrics.modelAttempts || 0 }}</dd>
          </div>
          <div v-for="metric in reliabilityMetrics" :key="metric.key">
            <dt>{{ metric.label }}</dt>
            <dd>{{ metric.value }}</dd>
          </div>
          <div>
            <dt>Model P50 / P95</dt>
            <dd>{{ formatDuration(metrics.modelP50Ms) }} / {{ formatDuration(metrics.modelP95Ms) }}</dd>
          </div>
          <div>
            <dt>Validation P50 / P95</dt>
            <dd>{{ formatDuration(metrics.validationP50Ms) }} / {{ formatDuration(metrics.validationP95Ms) }}</dd>
          </div>
        </dl>

        <ul v-if="providerRows.length" class="admin-monitoring-provider__models">
          <li v-for="row in providerRows" :key="`${row.provider}-${row.model}`">
            <span>
              {{ row.provider || 'legacy_unknown' }}
              <small>{{ row.model || 'unknown model' }}</small>
            </span>
            <strong>{{ row.count }}</strong>
          </li>
        </ul>
      </div>
    </details>
  </section>
</template>
