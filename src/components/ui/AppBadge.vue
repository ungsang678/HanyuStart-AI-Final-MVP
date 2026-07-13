<script setup>
defineProps({
  variant: {
    type: String,
    default: 'neutral',
  },
})
</script>

<template>
  <span class="app-badge" :class="`app-badge--${variant}`">
    <slot />
  </span>
</template>
