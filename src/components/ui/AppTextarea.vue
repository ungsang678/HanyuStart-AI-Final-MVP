<script setup>
defineProps({
  id: {
    type: String,
    required: true,
  },
  label: {
    type: String,
    required: true,
  },
  modelValue: {
    type: String,
    default: '',
  },
  placeholder: {
    type: String,
    default: '',
  },
  rows: {
    type: Number,
    default: 4,
  },
  error: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:modelValue'])
</script>

<template>
  <label class="app-textarea" :class="{ 'app-textarea--invalid': error }" :for="id">
    <span class="app-textarea__label">{{ label }}</span>
    <textarea
      :id="id"
      :value="modelValue"
      :rows="rows"
      :placeholder="placeholder"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? `${id}-error` : undefined"
      @input="emit('update:modelValue', $event.target.value)"
    />
    <small v-if="error" :id="`${id}-error`" class="app-textarea__message">
      {{ error }}
    </small>
  </label>
</template>
