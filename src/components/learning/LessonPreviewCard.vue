<script setup>
import { computed } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'

import AppAssetIcon from '../ui/AppAssetIcon.vue'

const props = defineProps({
  lesson: {
    type: Object,
    required: true,
  },
  mode: {
    type: String,
    default: 'modal',
    validator: (value) => ['route', 'modal'].includes(value),
  },
  to: {
    type: [String, Object],
    default: null,
  },
})

const emit = defineEmits(['preview'])

const routeTarget = computed(() => props.to || `/app/lessons/${props.lesson.id}`)

function openPreview() {
  emit('preview', props.lesson)
}
</script>

<template>
  <RouterLink v-if="mode === 'route'" class="lesson-preview-card lesson-preview-card--interactive" :to="routeTarget">
    <AppAssetIcon :src="lesson.icon" :alt="lesson.title" size="lg" variant="white" shape="rounded" />

    <div class="lesson-preview-card__body">
      <h3>{{ lesson.title }}</h3>
      <strong>{{ lesson.hanzi }}</strong>
      <span>{{ lesson.pinyin }}</span>
      <p>{{ lesson.meta }}</p>
    </div>

    <ChevronRight class="lesson-preview-card__chevron" :size="18" aria-hidden="true" />
  </RouterLink>

  <button v-else class="lesson-preview-card lesson-preview-card--interactive" type="button" @click="openPreview">
    <AppAssetIcon :src="lesson.icon" :alt="lesson.title" size="lg" variant="white" shape="rounded" />

    <div class="lesson-preview-card__body">
      <h3>{{ lesson.title }}</h3>
      <strong>{{ lesson.hanzi }}</strong>
      <span>{{ lesson.pinyin }}</span>
      <p>{{ lesson.meta }}</p>
    </div>

    <ChevronRight class="lesson-preview-card__chevron" :size="18" aria-hidden="true" />
  </button>
</template>