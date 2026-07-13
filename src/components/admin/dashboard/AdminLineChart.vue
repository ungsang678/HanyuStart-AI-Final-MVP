<script setup>
import { computed } from 'vue'

const props = defineProps({
  title: {
    type: String,
    default: 'Hoạt động 7 ngày gần nhất',
  },
  points: {
    type: Array,
    default: () => [],
  },
  series: {
    type: Array,
    default: () => [
      { key: 'ai', label: 'Lượt AI' },
      { key: 'quiz', label: 'Lượt quiz' },
      { key: 'users', label: 'Người dùng mới' },
    ],
  },
  emptyMessage: {
    type: String,
    default: 'Chưa có nhiều dữ liệu xu hướng.',
  },
})

const width = 640
const height = 160
const paddingX = 24
const paddingY = 22

function toNumber(value) {
  const numberValue = Number(value || 0)
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : 0
}

const normalizedPoints = computed(() =>
  (props.points || []).map((point, index) => ({
    label: point.label || `Ngày ${index + 1}`,
    ai: toNumber(point.ai),
    quiz: toNumber(point.quiz),
    users: toNumber(point.users),
    progress: toNumber(point.progress),
  })),
)

const hasPoints = computed(() => normalizedPoints.value.length > 0)

const maxValue = computed(() => {
  const values = normalizedPoints.value.flatMap((point) =>
    props.series.map((item) => toNumber(point[item.key])),
  )

  return Math.max(0, ...values)
})

const shouldShowEmpty = computed(() => !hasPoints.value)

function getX(index) {
  if (normalizedPoints.value.length <= 1) return width / 2

  const chartWidth = width - paddingX * 2
  return paddingX + (index / (normalizedPoints.value.length - 1)) * chartWidth
}

function getY(value) {
  const chartHeight = height - paddingY * 2

  if (maxValue.value <= 0) {
    return height - paddingY
  }

  return height - paddingY - (toNumber(value) / maxValue.value) * chartHeight
}

function getPolyline(key) {
  return normalizedPoints.value
    .map((point, index) => `${getX(index)},${getY(point[key])}`)
    .join(' ')
}

const gridLines = computed(() => {
  const chartHeight = height - paddingY * 2
  return [0.25, 0.5, 0.75].map((ratio) => paddingY + chartHeight * ratio)
})
</script>

<template>
  <section class="admin-dashboard-panel admin-line-chart-panel">
    <div class="admin-dashboard-panel__head">
      <h2>{{ title }}</h2>
    </div>

    <div v-if="!shouldShowEmpty" class="admin-line-chart">
      <svg
        class="admin-line-chart__svg"
        :viewBox="`0 0 ${width} ${height}`"
        role="img"
        :aria-label="title"
      >
        <line
          v-for="lineY in gridLines"
          :key="lineY"
          :x1="paddingX"
          :x2="width - paddingX"
          :y1="lineY"
          :y2="lineY"
          class="admin-line-chart__grid"
        />

        <line
          :x1="paddingX"
          :x2="width - paddingX"
          :y1="height - paddingY"
          :y2="height - paddingY"
          class="admin-line-chart__axis"
        />

        <polyline
          v-for="item in series"
          :key="item.key"
          class="admin-line-chart__line"
          :class="`admin-line-chart__line--${item.key}`"
          :points="getPolyline(item.key)"
        />

        <g v-for="(point, index) in normalizedPoints" :key="point.label">
          <text
            class="admin-line-chart__label"
            :x="getX(index)"
            :y="height - 6"
            text-anchor="middle"
          >
            {{ point.label }}
          </text>
        </g>
      </svg>

      <div class="admin-line-chart__legend">
        <span v-for="item in series" :key="item.key">
          <i :class="`admin-line-chart__dot admin-line-chart__dot--${item.key}`" />
          {{ item.label }}
        </span>
      </div>

      <p v-if="maxValue === 0" class="admin-dashboard-empty-hint">
        {{ emptyMessage }}
      </p>
    </div>

    <p v-else class="admin-dashboard-empty-hint">{{ emptyMessage }}</p>
  </section>
</template>
