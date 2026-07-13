<script setup>
import { ref } from 'vue'

import { ASSETS } from '../../constants/assets'

defineProps({
  src: {
    type: String,
    required: true,
  },
  alt: {
    type: String,
    default: '',
  },
  size: {
    type: String,
    default: 'md',
  },
  variant: {
    type: String,
    default: 'soft',
  },
  shape: {
    type: String,
    default: 'rounded',
  },
})

const fallbackApplied = ref(false)

function useFallback(event) {
  if (fallbackApplied.value) return

  fallbackApplied.value = true
  event.currentTarget.src = ASSETS.placeholders.image
}
</script>

<template>
  <span class="asset-icon" :class="[`asset-icon--${size}`, `asset-icon--${variant}`, `asset-icon--${shape}`]">
    <img
      :src="src"
      :alt="alt"
      loading="lazy"
      decoding="async"
      @error="useFallback"
    />
  </span>
</template>
