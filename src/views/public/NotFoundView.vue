<script setup>
import EmptyState from '../../components/feedback/EmptyState.vue'
import { ASSETS } from '../../constants/assets'
</script>

<template>
  <section class="status-page">
    <div class="status-card status-card--image">
      <EmptyState
        eyebrow="404"
        title="Không tìm thấy trang"
        description="Trang bạn đang tìm có thể đã bị di chuyển hoặc không tồn tại."
        :image-src="ASSETS.illustrations.emptyStateReading"
        action-label="Về trang chủ"
        action-to="/"
      />
    </div>
  </section>
</template>
