<script setup>
import AppButton from '../ui/AppButton.vue'

defineProps({
  eyebrow: {
    type: String,
    default: '',
  },
  title: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    default: '',
  },
  imageSrc: {
    type: String,
    default: '',
  },
  imageAlt: {
    type: String,
    default: '',
  },
  actionLabel: {
    type: String,
    default: '',
  },
  actionTo: {
    type: [String, Object],
    default: null,
  },
})
</script>

<template>
  <div class="empty-state">
    <img v-if="imageSrc" :src="imageSrc" :alt="imageAlt" />

    <div class="empty-state__copy">
      <p v-if="eyebrow" class="eyebrow">{{ eyebrow }}</p>
      <h1>{{ title }}</h1>
      <p v-if="description">{{ description }}</p>
    </div>

    <slot name="actions">
      <AppButton v-if="actionLabel && actionTo" :to="actionTo">{{ actionLabel }}</AppButton>
    </slot>
  </div>
</template>
