<script setup>
import { computed } from 'vue'

const props = defineProps({
  status: {
    type: String,
    required: true,
  },
})

const statusConfig = Object.freeze({
  active: { label: 'Đang hoạt động', tone: 'success' },
  archived: { label: 'Đã lưu trữ', tone: 'neutral' },
  inactive: { label: 'Không hoạt động', tone: 'neutral' },
  published: { label: 'Đã xuất bản', tone: 'success' },
  draft: { label: 'Bản nháp', tone: 'warning' },
  success: { label: 'Thành công', tone: 'success' },
  requires_review: { label: 'Cần kiểm duyệt', tone: 'warning' },
  clarify: { label: 'Cần làm rõ', tone: 'info' },
  rejected: { label: 'Bị từ chối', tone: 'danger' },
  error: { label: 'Lỗi', tone: 'danger' },
  timeout: { label: 'Timeout', tone: 'danger' },
  rate_limited: { label: 'Rate limited', tone: 'warning' },
  offline: { label: 'Offline', tone: 'danger' },
  unauthorized: { label: 'Chưa xác thực', tone: 'danger' },
  forbidden: { label: 'Không có quyền', tone: 'danger' },
  configuration_error: { label: 'Lỗi cấu hình', tone: 'danger' },
  fallback: { label: 'Dự phòng', tone: 'warning' },
  locked: { label: 'Đã khóa', tone: 'neutral' },
  blocked: { label: 'Bị chặn', tone: 'danger' },
  unknown: { label: 'Chưa xác định', tone: 'neutral' },
})

const normalizedStatus = computed(() => String(props.status || 'unknown').trim() || 'unknown')
const config = computed(() => statusConfig[normalizedStatus.value] || {
  label: normalizedStatus.value,
  tone: 'neutral',
})
</script>

<template>
  <span
    class="admin-status-badge"
    :class="[
      `admin-status-badge--${normalizedStatus}`,
      `admin-status-badge--tone-${config.tone}`,
    ]"
  >
    {{ config.label }}
  </span>
</template>
