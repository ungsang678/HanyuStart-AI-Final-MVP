<script setup>
defineProps({
  rows: {
    type: Array,
    default: () => [],
  },
  timeScopeLabel: {
    type: String,
    default: 'Hôm nay',
  },
})
</script>

<template>
  <section class="admin-monitoring-panel admin-monitoring-sources" aria-labelledby="source-distribution-title">
    <header class="admin-monitoring-panel__header">
      <div>
        <p class="admin-monitoring-section-eyebrow">Nguồn phản hồi</p>
        <h2 id="source-distribution-title">Phân bố nguồn trả lời</h2>
      </div>
      <p>{{ timeScopeLabel }} · Chỉ hiển thị nguồn có dữ liệu.</p>
    </header>

    <ul v-if="rows.length" class="admin-monitoring-sources__list">
      <li v-for="row in rows" :key="row.source">
        <div class="admin-monitoring-sources__label">
          <span>{{ row.label }}</span>
          <strong>{{ row.count }} · {{ row.percentage }}%</strong>
        </div>
        <div class="admin-monitoring-sources__track" aria-hidden="true">
          <span :style="{ width: `${Math.max(row.percentage, row.count ? 5 : 0)}%` }" />
        </div>
      </li>
    </ul>

    <p v-else class="ui-note">Chưa có nguồn trả lời hợp lệ trong phạm vi này.</p>
  </section>
</template>
