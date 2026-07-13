<script setup>
defineProps({
  status: {
    type: String,
    required: true,
  },
})

const labels = {
  active: 'Đang hoạt động',
  archived: 'Đã lưu trữ',
  inactive: 'Không hoạt động',
  published: 'Đã xuất bản',
  draft: 'Bản nháp',
  success: 'Thành công',
  error: 'Lỗi',
  fallback: 'Dự phòng',
  locked: 'Đã khóa',
  blocked: 'Bị chặn',
}
</script>

<template>
  <span class="admin-status-badge" :class="`admin-status-badge--${status}`">
    {{ labels[status] || status }}
  </span>
</template>
