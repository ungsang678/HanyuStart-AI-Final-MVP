<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

const props = defineProps({
  variant: {
    type: String,
    default: 'primary',
  },
  size: {
    type: String,
    default: 'md',
  },
  to: {
    type: [String, Object],
    default: null,
  },
  type: {
    type: String,
    default: 'button',
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const componentType = computed(() => (props.to ? RouterLink : 'button'))
</script>

<template>
  <component
    :is="componentType"
    class="app-button"
    :class="[`app-button--${variant}`, `app-button--${size}`, { 'app-button--disabled': disabled }]"
    :to="disabled ? undefined : to || undefined"
    :type="to ? undefined : type"
    :disabled="!to ? disabled : undefined"
    :aria-disabled="disabled ? 'true' : undefined"
    :tabindex="disabled && to ? -1 : undefined"
  >
    <slot />
  </component>
</template>
