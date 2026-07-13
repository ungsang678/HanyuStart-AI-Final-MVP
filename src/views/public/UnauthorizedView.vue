<script setup>
import ErrorState from '../../components/feedback/ErrorState.vue'
</script>

<template>
  <section class="status-page">
    <div class="status-card">
      <ErrorState
        eyebrow="403"
        title="Bạn không có quyền truy cập"
        description="Tài khoản của bạn không có quyền mở trang này hoặc đã bị giới hạn."
        primary-label="Về trang chủ"
        primary-to="/"
        secondary-label="Đăng nhập"
        secondary-to="/login"
      />
    </div>
  </section>
</template>
