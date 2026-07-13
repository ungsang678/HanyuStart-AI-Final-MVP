<script setup>
import AppTabs from '../ui/AppTabs.vue'

defineProps({
  topics: {
    type: Array,
    required: true,
  },
  modelValue: {
    type: String,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue'])
</script>

<template>
  <AppTabs
    :items="[{ value: 'all', label: 'Tất cả' }, ...topics.map((topic) => ({ value: topic.id, label: topic.label || topic.titleVi || topic.id }))]"
    :model-value="modelValue"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>