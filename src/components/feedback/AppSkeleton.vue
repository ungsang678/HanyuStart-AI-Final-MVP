<script setup>
defineProps({
  variant: {
    type: String,
    default: 'text',
  },
  lines: {
    type: Number,
    default: 1,
  },
})
</script>

<template>
  <span class="app-skeleton-group" aria-hidden="true">
    <span
      v-for="line in lines"
      :key="line"
      class="app-skeleton"
      :class="[`app-skeleton--${variant}`, { 'app-skeleton--short': line === lines && lines > 1 }]"
    />
  </span>
</template>
