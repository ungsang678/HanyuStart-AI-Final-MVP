<script setup>
const props = defineProps({
  id: {
    type: String,
    required: true,
  },
  label: {
    type: String,
    required: true,
  },
  modelValue: {
    type: [String, Number],
    default: '',
  },
  type: {
    type: String,
    default: 'text',
  },
  min: {
    type: [String, Number],
    default: undefined,
  },
  max: {
    type: [String, Number],
    default: undefined,
  },
  step: {
    type: [String, Number],
    default: undefined,
  },
  inputmode: {
    type: String,
    default: '',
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

function emitInput(event) {
  const value = event.target.value
  if (props.type === 'number') {
    emit('update:modelValue', value === '' ? '' : Number(value))
    return
  }

  emit('update:modelValue', value)
}
</script>

<template>
  <label class="app-input" :class="{ 'app-input--invalid': error }" :for="id">
    <span class="app-input__label">{{ label }}</span>

    <input
      :id="id"
      :name="name || id"
      :type="type"
      :value="modelValue"
      :min="min"
      :max="max"
      :step="step"
      :inputmode="inputmode || undefined"
      :placeholder="placeholder"
      :autocomplete="autocomplete || undefined"
      :required="required"
      :disabled="disabled"
      :aria-invalid="error ? 'true' : 'false'"
      :aria-describedby="error ? `${id}-error` : hint ? `${id}-hint` : undefined"
      @input="emitInput"
    />

    <small v-if="error" :id="`${id}-error`" class="app-input__message app-input__message--error">
      {{ error }}
    </small>
    <small v-else-if="hint" :id="`${id}-hint`" class="app-input__message">{{ hint }}</small>
  </label>
</template>
