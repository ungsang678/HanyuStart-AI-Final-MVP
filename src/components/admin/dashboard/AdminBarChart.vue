<script setup>
import { computed } from 'vue'

const props = defineProps({
  title: {
    type: String,
    required: true,
  },
  items: {
    type: Array,
    default: () => [],
  },
  emptyMessage: {
    type: String,
    default: 'Chưa có dữ liệu để hiển thị.',
  },
})

function toNumber(value) {
  const numberValue = Number(value || 0)
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : 0
}

const normalizedItems = computed(() =>
  (props.items || []).map((item, index) => ({
    id: item.id || item.key || item.action || item.label || `chart-item-${index}`,
    label: item.label || item.name || 'Không rõ',
    value: toNumber(item.value ?? item.count),
  })),
)

const maxValue = computed(() => Math.max(0, ...normalizedItems.value.map((item) => item.value)))

function getBarWidth(value) {
  if (maxValue.value <= 0) return '0%'
  return `${Math.round((value / maxValue.value) * 100)}%`
}
</script>

<template>
  <section class="admin-dashboard-panel">
    <div class="admin-dashboard-panel__head">
      <h2>{{ title }}</h2>
    </div>

    <div v-if="normalizedItems.length" class="admin-bar-chart">
      <div v-for="item in normalizedItems" :key="item.id" class="admin-bar-chart__row">
        <span class="admin-bar-chart__label" :title="item.label">{{ item.label }}</span>

        <span class="admin-bar-chart__track" aria-hidden="true">
          <span class="admin-bar-chart__bar" :style="{ width: getBarWidth(item.value) }" />
        </span>

        <strong>{{ item.value }}</strong>
      </div>

      <p v-if="maxValue === 0" class="admin-dashboard-empty-hint">
        Chưa có dữ liệu phát sinh. Số liệu sẽ cập nhật khi người dùng bắt đầu hoạt động.
      </p>
    </div>

    <p v-else class="admin-dashboard-empty-hint">{{ emptyMessage }}</p>
  </section>
</template>