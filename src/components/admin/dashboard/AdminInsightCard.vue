<script setup>
import { computed } from 'vue'

const props = defineProps({
  insight: {
    type: Object,
    required: true,
  },
})

const statusLabel = computed(() => {
  if (props.insight?.status === 'warning') return 'Cần chú ý'
  if (props.insight?.status === 'error') return 'Có lỗi'
  if (props.insight?.status === 'empty') return 'Chưa có dữ liệu'
  return ''
})

const isWarning = computed(() => props.insight?.status === 'warning')
const isError = computed(() => props.insight?.status === 'error')
const isEmpty = computed(() => props.insight?.status === 'empty')
</script>

<template>
  <article
    class="admin-insight-card"
    :class="{
      'admin-insight-card--warning': isWarning,
      'admin-insight-card--error': isError,
      'admin-insight-card--empty': isEmpty,
    }"
  >
    <div class="admin-insight-card__head">
      <span>{{ insight.label }}</span>
      <small v-if="statusLabel">{{ statusLabel }}</small>
    </div>

    <strong>{{ insight.value }}</strong>

    <p>{{ insight.detail || 'Dữ liệu phân tích từ hệ thống.' }}</p>
  </article>
</template>
