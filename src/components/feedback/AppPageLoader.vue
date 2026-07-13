<script setup>
import AppSkeleton from './AppSkeleton.vue'
</script>

<template>
  <section class="page-loader" aria-label="Đang tải trang">
    <AppSkeleton variant="title" />
    <AppSkeleton :lines="3" />
    <div class="page-loader__grid">
      <AppSkeleton variant="card" />
      <AppSkeleton variant="card" />
      <AppSkeleton variant="card" />
    </div>
  </section>
</template>
