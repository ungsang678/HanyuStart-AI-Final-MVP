<script setup>
import SmartImage from './SmartImage.vue'

defineProps({
  image: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <article class="image-preview-panel">
    <div class="image-preview-panel__frame">
      <SmartImage :source="image.source" />
    </div>
    <div>
      <h2>{{ image.title }}</h2>
      <p>{{ image.alt || image.meta?.altText || image.source?.alt }}</p>
      <dl>
        <div>
          <dt>Type</dt>
          <dd>{{ image.usage || image.imageType || 'library' }}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{{ image.status }}</dd>
        </div>
        <div>
          <dt>Usage</dt>
          <dd>{{ image.usageCount || 0 }}</dd>
        </div>
        <div>
          <dt>Image ID</dt>
          <dd>{{ image.imageId }}</dd>
        </div>
      </dl>
    </div>
  </article>
</template>
