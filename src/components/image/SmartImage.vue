<script setup>
import { computed, ref, toRef, watch } from 'vue'

import { ASSETS } from '../../constants/assets'
import { useRuntimeImage } from '../../composables/useRuntimeImage'

const props = defineProps({
  source: {
    type: Object,
    default: () => ({
      type: 'none',
      fallbackPath: ASSETS.placeholders.image,
      alt: '',
    }),
  },
})

const hasError = ref(false)
const sourceRef = toRef(props, 'source')
const { dataUrl: runtimeDataUrl } = useRuntimeImage(sourceRef)

const imageSource = computed(() => {
  const fallbackPath = props.source?.fallbackPath || ASSETS.placeholders.image
  if (hasError.value) return fallbackPath
  if (props.source?.type === 'static') return props.source.staticPath || props.source.path || fallbackPath
  if (props.source?.type === 'rtdb' || props.source?.type === 'avatar') {
    return runtimeDataUrl.value || fallbackPath
  }
  return fallbackPath
})

const imageAlt = computed(() => props.source?.alt || '')

watch(
  () => props.source,
  () => {
    hasError.value = false
  },
)

function useFallback() {
  hasError.value = true
}
</script>

<template>
  <img
    class="smart-image"
    :src="imageSource"
    :alt="imageAlt"
    loading="lazy"
    decoding="async"
    @error="useFallback"
  />
</template>
