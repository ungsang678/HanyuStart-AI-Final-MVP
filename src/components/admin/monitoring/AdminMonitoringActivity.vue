<script setup>
import { computed } from 'vue'

import AdminPagination from '../AdminPagination.vue'
import AdminStatusBadge from '../AdminStatusBadge.vue'

const props = defineProps({
  rows: {
    type: Array,
    default: () => [],
  },
  currentPage: {
    type: Number,
    required: true,
  },
  pageCount: {
    type: Number,
    required: true,
  },
  totalItems: {
    type: Number,
    required: true,
  },
  pageSize: {
    type: Number,
    required: true,
  },
})

const emit = defineEmits(['page'])

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
})

const normalizedRows = computed(() => props.rows.map((row) => ({
  ...row,
  displayTime: formatDateTime(row.createdAt),
  displayLatency: formatDuration(row.totalMs),
  displaySource: row.sourceLabel || row.source || 'Không xác định',
  displayProvider: row.provider || (row.isLegacyRecord ? 'legacy_unknown' : '—'),
  displayModel: row.model || '—',
})))

function formatDateTime(value) {
  if (!value) return 'Chưa có thời gian'

  const date = typeof value?.toDate === 'function'
    ? value.toDate()
    : value instanceof Date
      ? value
      : typeof value === 'object' && typeof value.seconds === 'number'
        ? new Date(value.seconds * 1000)
        : new Date(value)

  if (Number.isNaN(date?.getTime?.())) return 'Không rõ thời gian'
  return dateTimeFormatter.format(date)
}

function formatDuration(value) {
  const milliseconds = Number(value || 0)
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`
  return `${(milliseconds / 1000).toFixed(milliseconds >= 10_000 ? 0 : 1)} giây`
}
</script>

<template>
  <section
    class="admin-monitoring-panel admin-monitoring-activity"
    data-testid="monitoring-recent-requests"
    aria-labelledby="recent-activity-title"
  >
    <header class="admin-monitoring-panel__header">
      <div>
        <p class="admin-monitoring-section-eyebrow">Nhật ký gần đây</p>
        <h2 id="recent-activity-title">Hoạt động Hanyu Panda</h2>
      </div>
      <p>Thông tin kỹ thuật được thu gọn để ưu tiên khả năng đọc.</p>
    </header>

    <div v-if="normalizedRows.length" class="admin-monitoring-activity__list" role="table">
      <div class="admin-monitoring-activity__head" role="row">
        <span role="columnheader">Thời gian</span>
        <span role="columnheader">Hoạt động</span>
        <span role="columnheader">Trạng thái</span>
        <span role="columnheader">Nguồn</span>
        <span role="columnheader">Xử lý</span>
      </div>

      <article
        v-for="row in normalizedRows"
        :key="row.id || row.requestId"
        class="admin-monitoring-activity__row"
        role="row"
      >
        <time role="cell">{{ row.displayTime }}</time>

        <div class="admin-monitoring-activity__summary" role="cell">
          <strong>{{ row.label }}</strong>
          <small>{{ row.user }} · {{ row.route || 'không có route' }}</small>
        </div>

        <div role="cell">
          <AdminStatusBadge :status="row.status" />
        </div>

        <div class="admin-monitoring-activity__source" role="cell">
          <strong>{{ row.displaySource }}</strong>
          <small>{{ row.cacheHit ? `Cache ${row.cacheLayer || 'hit'}` : 'Cache miss' }}</small>
        </div>

        <div class="admin-monitoring-activity__latency" role="cell">
          <strong>{{ row.displayLatency }}</strong>
          <small v-if="row.draftId">Draft đã tạo</small>
          <small v-else-if="row.draftPersistenceFailed" class="is-error">Lưu draft thất bại</small>
          <small v-else-if="row.draftPersistenceSkipped">Bỏ qua lưu draft</small>
        </div>

        <details class="admin-monitoring-activity__details">
          <summary>Xem chi tiết</summary>
          <dl>
            <div>
              <dt>Request ID</dt>
              <dd>{{ row.requestId || '—' }}</dd>
            </div>
            <div>
              <dt>Query hash</dt>
              <dd>{{ row.queryHash || '—' }}</dd>
            </div>
            <div>
              <dt>Environment</dt>
              <dd>{{ row.environment || '—' }}</dd>
            </div>
            <div>
              <dt>Provider</dt>
              <dd>{{ row.displayProvider }}</dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{{ row.displayModel }}</dd>
            </div>
            <div>
              <dt>Model / validation</dt>
              <dd>{{ row.modelMs || 0 }} ms / {{ row.validationMs || 0 }} ms</dd>
            </div>
            <div>
              <dt>Attempt / retry</dt>
              <dd>{{ row.attemptCount || 1 }} / {{ row.retryUsed ? 'Có' : 'Không' }}</dd>
            </div>
            <div>
              <dt>Draft</dt>
              <dd>{{ row.draftId || 'Chưa tạo' }}</dd>
            </div>
          </dl>

          <p v-if="row.draftPersistenceFailed" class="admin-monitoring-activity__error">
            Không lưu được bản nháp nền.
            <template v-if="row.draftPersistenceErrorCode">
              Mã lỗi: {{ row.draftPersistenceErrorCode }}.
            </template>
            <template v-if="row.draftPersistenceErrorMessage">
              {{ row.draftPersistenceErrorMessage }}
            </template>
          </p>

          <p v-else-if="row.draftPersistenceSkipped" class="admin-monitoring-activity__warning">
            Chưa lưu bản nháp: {{ row.draftPersistenceSkippedReason || 'không rõ nguyên nhân' }}.
          </p>
        </details>
      </article>
    </div>

    <p v-else class="ui-note">Chưa có hoạt động phù hợp bộ lọc.</p>

    <AdminPagination
      :current-page="currentPage"
      :page-count="pageCount"
      :total-items="totalItems"
      :page-size="pageSize"
      @page="emit('page', $event)"
    />
  </section>
</template>
