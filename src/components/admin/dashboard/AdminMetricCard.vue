<script setup>
import { computed } from 'vue'
import {
  AlertTriangle,
  Bot,
  BookOpen,
  FileText,
  Folder,
  HelpCircle,
  Image,
  Users,
} from 'lucide-vue-next'

const props = defineProps({
  metric: {
    type: Object,
    required: true,
  },
  compact: {
    type: Boolean,
    default: false,
  },
})

const errorStatuses = new Set(['error', 'permissionDenied', 'indexRequired'])

const isError = computed(() => errorStatuses.has(props.metric?.status))

const metricIcon = computed(() => {
  const icons = {
    users: Users,
    publishedLessons: BookOpen,
    quizAttempts: HelpCircle,
    aiToday: Bot,
    topics: Folder,
    draftLessons: FileText,
    runtimeImages: Image,
    warnings: AlertTriangle,
  }

  return icons[props.metric?.key] || HelpCircle
})

const iconToneClass = computed(() => `admin-metric-card__icon--${props.metric?.key || 'default'}`)

const displayValue = computed(() => {
  if (isError.value) return 'Không tải được'

  const value = props.metric?.value

  if (value === null || value === undefined || value === '') {
    return 0
  }

  if (typeof value === 'number') {
    return new Intl.NumberFormat('vi-VN').format(value)
  }

  return value
})

const statusLabel = computed(() => {
  if (props.metric?.status === 'permissionDenied') return 'Thiếu quyền'
  if (props.metric?.status === 'indexRequired') return 'Cần index'
  if (props.metric?.status === 'error') return 'Lỗi tải'
  if (props.metric?.status === 'empty') return 'Chưa có dữ liệu'

  return ''
})
</script>

<template>
  <article
    class="admin-metric-card"
    :class="{
      'admin-metric-card--compact': compact,
      'admin-metric-card--error': isError,
      'admin-metric-card--empty': metric.status === 'empty',
    }"
  >
    <span class="admin-metric-card__icon" :class="iconToneClass">
      <component :is="metricIcon" :size="18" aria-hidden="true" />
    </span>

    <div class="admin-metric-card__head">
      <span>{{ metric.label }}</span>
      <small v-if="statusLabel">{{ statusLabel }}</small>
    </div>

    <strong>{{ displayValue }}</strong>

    <p>{{ metric.detail || metric.helper || 'Dữ liệu thật từ hệ thống' }}</p>
  </article>
</template>
