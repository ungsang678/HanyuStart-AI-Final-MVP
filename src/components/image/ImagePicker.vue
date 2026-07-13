<script setup>
import { computed, onMounted } from 'vue'

import SmartImage from './SmartImage.vue'
import { ASSETS } from '../../constants/assets'
import { useImageLibraryStore } from '../../stores/image-library.store'

const props = defineProps({
  modelValue: {
    type: Object,
    default: null,
  },
  images: {
    type: Array,
    default: () => [],
  },
  selectedImageId: {
    type: String,
    default: '',
  },
  includeNone: {
    type: Boolean,
    default: true,
  },
  variant: {
    type: String,
    default: 'card',
  },
})

const emit = defineEmits(['select', 'update:modelValue'])
const imageLibraryStore = useImageLibraryStore()

const availableImages = computed(() => (props.images.length ? props.images : imageLibraryStore.images))
const selectedId = computed(() => props.modelValue?.imageId || props.selectedImageId || '')

function sourceFromImage(image) {
  return image.source || {
    type: 'rtdb',
    imageId: image.imageId || image.id,
    variant: props.variant,
    fallbackPath: ASSETS.placeholders.image,
    alt: image.alt || image.title || 'Runtime image',
  }
}

function selectImage(image) {
  const source = sourceFromImage(image)
  emit('update:modelValue', source)
  emit('select', source.imageId || image.imageId || image.id)
}

function clearImage() {
  const source = {
    type: 'none',
    fallbackPath: ASSETS.placeholders.image,
    alt: 'No image selected',
  }
  emit('update:modelValue', source)
  emit('select', '')
}

onMounted(() => {
  if (!props.images.length && imageLibraryStore.images.length === 0) {
    imageLibraryStore.fetchImages('active').catch(() => {})
  }
})
</script>

<template>
  <div class="image-picker">
    <button
      v-if="includeNone"
      class="image-picker__item"
      :class="{ 'image-picker__item--selected': !selectedId }"
      type="button"
      @click="clearImage"
    >
      <SmartImage :source="{ type: 'none', fallbackPath: ASSETS.placeholders.image, alt: 'No image' }" />
      <span>None</span>
    </button>
    <button
      v-for="image in availableImages"
      :key="image.imageId || image.id"
      class="image-picker__item"
      :class="{ 'image-picker__item--selected': selectedId === (image.imageId || image.id) }"
      type="button"
      @click="selectImage(image)"
    >
      <SmartImage :source="sourceFromImage(image)" />
      <span>{{ image.title }}</span>
    </button>
  </div>
</template>
