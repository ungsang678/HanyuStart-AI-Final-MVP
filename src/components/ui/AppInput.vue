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
  type: {
    type: String,
    default: 'text',
  },
  name: {
    type: String,
    default: '',
  },
  placeholder: {
    type: String,
    default: '',
  },
  autocomplete: {
    type: String,
    default: '',
  },
  error: {
    type: String,
    default: '',
  },
  hint: {
    type: String,
    default: '',
  },
  required: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue'])
</script>

<template>
  <label class="app-input" :class="{ 'app-input--invalid': error }" :for="id">
    <span class="app-input__label">{{ label }}</span>

    <input
      :id="id"
      :name="name || id"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :autocomplete="autocomplete || undefined"
      :required="required"
      :disabled="disabled"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? `${id}-error` : hint ? `${id}-hint` : undefined"
      @input="emit('update:modelValue', $event.target.value)"
    />

    <small v-if="error" :id="`${id}-error`" class="app-input__message app-input__message--error">
      {{ error }}
    </small>
    <small v-else-if="hint" :id="`${id}-hint`" class="app-input__message">{{ hint }}</small>
  </label>
</template>
