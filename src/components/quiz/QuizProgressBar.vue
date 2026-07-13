<script setup>
import AppProgressBar from '../ui/AppProgressBar.vue'

defineProps({
  current: {
    type: Number,
    required: true,
  },
  total: {
    type: Number,
    required: true,
  },
})
</script>

<template>
  <AppProgressBar :value="Math.round((current / total) * 100)" :label="`Câu ${current} / ${total}`" />
</template>
