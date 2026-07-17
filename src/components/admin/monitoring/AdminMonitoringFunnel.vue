<script setup>
defineProps({
  steps: {
    type: Array,
    default: () => [],
  },
})

const labelMap = Object.freeze({
  external_request: 'Yêu cầu External AI',
  valid_output: 'Kết quả hợp lệ',
  review_required: 'Cần kiểm duyệt',
  pending_draft: 'Bản nháp chờ duyệt',
  approved: 'Đã duyệt',
  published_official: 'Đã xuất bản',
  official_reuse: 'Tái sử dụng chính thức',
})

function displayLabel(step) {
  return labelMap[step.key] || step.label
}
</script>

<template>
  <section class="admin-monitoring-panel admin-monitoring-funnel" aria-labelledby="quality-funnel-title">
    <header class="admin-monitoring-panel__header">
      <div>
        <p class="admin-monitoring-section-eyebrow">Luồng chất lượng</p>
        <h2 id="quality-funnel-title">Từ request đến dữ liệu chính thức</h2>
      </div>
      <p>Theo dõi bước thất thoát để xác định đúng điểm nghẽn.</p>
    </header>

    <ol v-if="steps.length" class="admin-monitoring-funnel__list">
      <li
        v-for="(step, index) in steps"
        :key="step.key"
        class="admin-monitoring-funnel__step"
      >
        <div class="admin-monitoring-funnel__index">{{ index + 1 }}</div>
        <div class="admin-monitoring-funnel__content">
          <span>{{ displayLabel(step) }}</span>
          <strong>{{ step.count }}</strong>
          <small>
            {{ step.overallRate }}% tổng request
            <template v-if="index > 0"> · {{ step.conversionRate }}% từ bước trước</template>
          </small>
          <div class="admin-monitoring-funnel__track" aria-hidden="true">
            <span :style="{ width: `${Math.max(step.overallRate, step.count ? 6 : 0)}%` }" />
          </div>
        </div>
      </li>
    </ol>

    <p v-else class="ui-note">Chưa có dữ liệu luồng chất lượng trong phạm vi này.</p>
  </section>
</template>
