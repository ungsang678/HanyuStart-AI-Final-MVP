<script setup>
import { computed } from 'vue'

const props = defineProps({
  value: {
    type: Number,
    default: 0,
  },
  label: {
    type: String,
    default: '',
  },
  showValue: {
    type: Boolean,
    default: true,
  },
})

const normalizedValue = computed(() => Math.min(100, Math.max(0, props.value)))
const progressStyle = computed(() => ({ width: `${normalizedValue.value}%` }))
</script>

<template>
  <div class="app-progress" role="progressbar" :aria-label="label || 'Tiến độ'" :aria-valuenow="normalizedValue" aria-valuemin="0" aria-valuemax="100">
    <div v-if="label || showValue" class="app-progress__meta">
      <span v-if="label">{{ label }}</span>
      <strong v-if="showValue">{{ normalizedValue }}%</strong>
    </div>
    <div class="app-progress__track">
      <span class="app-progress__bar" :style="progressStyle" />
    </div>
  </div>
</template>
