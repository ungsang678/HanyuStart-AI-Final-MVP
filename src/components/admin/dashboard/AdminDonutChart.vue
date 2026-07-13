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
  centerLabel: {
    type: String,
    default: '',
  },
  centerValue: {
    type: String,
    default: '',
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
    id: item.id || item.key || item.label || `donut-item-${index}`,
    label: item.label || item.name || 'Không rõ',
    value: toNumber(item.value ?? item.count),
  })),
)

const totalValue = computed(() =>
  normalizedItems.value.reduce((sum, item) => sum + item.value, 0),
)

const mainItem = computed(() => {
  if (!normalizedItems.value.length) return null

  return normalizedItems.value.reduce((current, item) => {
    if (!current || item.value > current.value) return item
    return current
  }, null)
})

const mainPercent = computed(() => {
  if (!totalValue.value || !mainItem.value) return 0
  return Math.round((mainItem.value.value / totalValue.value) * 100)
})

const displayCenterValue = computed(() => {
  if (props.centerValue) return props.centerValue
  if (!totalValue.value) return '0%'
  return `${mainPercent.value}%`
})

const displayCenterLabel = computed(() => {
  if (props.centerLabel) return props.centerLabel
  return mainItem.value?.label || 'Tổng quan'
})

const conicGradient = computed(() => {
  if (!totalValue.value) {
    return 'conic-gradient(#DCEBFA 0deg 360deg)'
  }

  let start = 0

  const segments = normalizedItems.value.map((item, index) => {
    const size = (item.value / totalValue.value) * 360
    const end = start + size
    const color = palette[index % palette.length]
    const segment = `${color} ${start}deg ${end}deg`

    start = end

    return segment
  })

  return `conic-gradient(${segments.join(', ')})`
})

const hasData = computed(() => normalizedItems.value.length > 0 && totalValue.value > 0)

const palette = [
  '#2F6BFF',
  '#21B8C7',
  '#F5B942',
  '#EF6A6A',
  '#8B5CF6',
  '#38A3A5',
]
</script>

<template>
  <section class="admin-dashboard-panel admin-donut-panel">
    <div class="admin-dashboard-panel__head">
      <h2>{{ title }}</h2>
    </div>

    <div v-if="normalizedItems.length" class="admin-donut-chart">
      <div class="admin-donut-chart__visual">
        <div
          class="admin-donut-chart__ring"
          :class="{ 'admin-donut-chart__ring--empty': !hasData }"
          :style="{ background: conicGradient }"
          aria-hidden="true"
        >
          <div class="admin-donut-chart__center">
            <strong>{{ displayCenterValue }}</strong>
            <span>{{ displayCenterLabel }}</span>
          </div>
        </div>
      </div>

      <div class="admin-donut-chart__legend">
        <div
          v-for="(item, index) in normalizedItems"
          :key="item.id"
          class="admin-donut-chart__legend-item"
          :style="{ '--legend-color': palette[index % palette.length] }"
        >
          <span>{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
        </div>
      </div>

      <p v-if="!hasData" class="admin-dashboard-empty-hint">
        Chưa có dữ liệu phát sinh. Số liệu sẽ cập nhật khi người dùng bắt đầu hoạt động.
      </p>
    </div>

    <p v-else class="admin-dashboard-empty-hint">{{ emptyMessage }}</p>
  </section>
</template>
