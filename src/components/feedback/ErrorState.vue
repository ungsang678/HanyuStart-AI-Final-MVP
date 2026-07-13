<script setup>
import { AlertTriangle } from 'lucide-vue-next'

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
  primaryLabel: {
    type: String,
    default: '',
  },
  primaryTo: {
    type: [String, Object],
    default: null,
  },
  secondaryLabel: {
    type: String,
    default: '',
  },
  secondaryTo: {
    type: [String, Object],
    default: null,
  },
})
</script>

<template>
  <div class="error-state">
    <AlertTriangle :size="46" aria-hidden="true" />

    <div class="error-state__copy">
      <p v-if="eyebrow" class="eyebrow">{{ eyebrow }}</p>
      <h1>{{ title }}</h1>
      <p v-if="description">{{ description }}</p>
    </div>

    <div v-if="primaryLabel || secondaryLabel" class="error-state__actions">
      <AppButton v-if="primaryLabel && primaryTo" :to="primaryTo">{{ primaryLabel }}</AppButton>
      <AppButton v-if="secondaryLabel && secondaryTo" :to="secondaryTo" variant="secondary">
        {{ secondaryLabel }}
      </AppButton>
    </div>
  </div>
</template>
