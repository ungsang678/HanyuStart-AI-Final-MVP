<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { UploadCloud } from 'lucide-vue-next'

import { validateImageFile } from '../../services/rtdb/media-utils'

const props = defineProps({
  label: {
    type: String,
    default: 'Drop image here',
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['file-selected', 'invalid'])
const inputRef = ref(null)
const previewUrl = ref('')
const fileName = ref('')
const errorMessage = ref('')

const helperText = computed(() => (
  errorMessage.value || 'JPEG, PNG hoac WebP toi da 2MB. He thong se tao thumb/card/originalSmall.'
))

function revokePreview() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
}

function chooseFile() {
  if (!props.disabled) inputRef.value?.click()
}

function handleFileChange(event) {
  const [file] = event.target.files || []
  errorMessage.value = ''
  if (!file) return

  const validation = validateImageFile(file)
  if (!validation.valid) {
    errorMessage.value = validation.error
    emit('invalid', validation.error)
    return
  }

  revokePreview()
  previewUrl.value = URL.createObjectURL(file)
  fileName.value = file.name
  emit('file-selected', file)
}

onBeforeUnmount(revokePreview)
</script>

<template>
  <button
    class="image-uploader"
    type="button"
    :disabled="disabled"
    aria-label="Chon anh de upload"
    @click="chooseFile"
  >
    <img v-if="previewUrl" class="image-uploader__preview" :src="previewUrl" alt="" />
    <UploadCloud v-else :size="32" aria-hidden="true" />
    <strong>{{ label }}</strong>
    <p>{{ helperText }}</p>
    <small v-if="fileName">{{ fileName }}</small>
    <input ref="inputRef" type="file" accept="image/jpeg,image/png,image/webp" hidden @change="handleFileChange" />
  </button>
</template>
