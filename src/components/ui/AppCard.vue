<script setup>
import { ASSETS } from '../../constants/assets'

defineProps({
  title: {
    type: String,
    default: '',
  },
  description: {
    type: String,
    default: '',
  },
  imageSrc: {
    type: String,
    default: '',
  },
  imageAlt: {
    type: String,
    default: '',
  },
  compact: {
    type: Boolean,
    default: false,
  },
})

function useImageFallback(event) {
  event.currentTarget.src = ASSETS.placeholders.image
}
</script>

<template>
  <article class="app-card" :class="{ 'app-card--compact': compact }">
    <div v-if="imageSrc" class="app-card__media">
      <img :src="imageSrc" :alt="imageAlt" @error="useImageFallback" />
    </div>

    <div class="app-card__body">
      <slot name="badge" />
      <h3 v-if="title">{{ title }}</h3>
      <p v-if="description">{{ description }}</p>
      <slot />
    </div>
  </article>
</template>
