<script setup>
import AppProgressBar from '../ui/AppProgressBar.vue'

defineProps({
  item: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <article class="lesson-progress-card">
    <div>
      <h3>{{ item.label }}</h3>
      <p>{{ item.percent }}% hoàn thành</p>
    </div>
    <AppProgressBar :value="item.percent" :show-value="false" />
  </article>
</template>
