<script setup>
defineProps({
  errors: {
    type: Array,
    default: () => [],
  },
})
</script>

<template>
  <section v-if="errors.length" class="admin-dashboard-alert" role="status">
    <div class="admin-dashboard-alert__content">
      <strong>Một số thống kê chưa tải được</strong>
      <p>
        Một vài nguồn dữ liệu chưa thể đọc. Vui lòng kiểm tra quyền Firestore/RTDB
        hoặc đăng nhập lại tài khoản quản trị.
      </p>
    </div>

    <details class="admin-dashboard-alert__details">
      <summary>Chi tiết kỹ thuật</summary>

      <ul>
        <li v-for="item in errors" :key="item.source">
          <span>{{ item.sourceLabel || item.source }}</span>
          <small>{{ item.message }}</small>
        </li>
      </ul>
    </details>
  </section>
</template>