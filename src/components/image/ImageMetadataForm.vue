<script setup>
import AppInput from '../ui/AppInput.vue'

const props = defineProps({
  modelValue: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue'])

function updateField(field, value) {
  emit('update:modelValue', {
    ...props.modelValue,
    [field]: value,
  })
}
</script>

<template>
  <div class="image-metadata-form">
    <AppInput
      id="image-title"
      label="Image title"
      :model-value="modelValue.title"
      @update:model-value="updateField('title', $event)"
    />
    <AppInput
      id="image-alt"
      label="Alt text"
      :model-value="modelValue.altText"
      @update:model-value="updateField('altText', $event)"
    />
    <label class="admin-field">
      <span>Image type</span>
      <select :value="modelValue.imageType" @change="updateField('imageType', $event.target.value)">
        <option value="topic">topic</option>
        <option value="lesson_cover">lesson_cover</option>
        <option value="inline">inline</option>
        <option value="question">question</option>
        <option value="static_preset">static_preset</option>
      </select>
    </label>
    <label class="admin-field">
      <span>Status</span>
      <select :value="modelValue.status" @change="updateField('status', $event.target.value)">
        <option value="active">active</option>
        <option value="archived">archived</option>
      </select>
    </label>
  </div>
</template>
