<script setup>
import AppAssetIcon from '../ui/AppAssetIcon.vue'

defineProps({
  action: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <button class="ai-action-card" type="button">
    <AppAssetIcon :src="action.icon" :alt="action.title" size="md" variant="white" shape="rounded" />
    <span>{{ action.title }}</span>
    <small>{{ action.description }}</small>
  </button>
</template>
