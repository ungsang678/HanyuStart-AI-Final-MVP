<script setup>
import { ArrowRight } from 'lucide-vue-next'

import SmartImage from '../image/SmartImage.vue'
import AppButton from '../ui/AppButton.vue'
import AppProgressBar from '../ui/AppProgressBar.vue'

defineProps({
  lesson: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <article class="lesson-continue-card">
    <SmartImage :source="lesson.coverImageSource" />
    <div>
      <p class="app-eyebrow">Tiếp tục học</p>
      <h2>{{ lesson.titleVi }}</h2>
      <p>{{ lesson.descriptionVi }}</p>
      <AppProgressBar
        v-if="lesson.progressPercent != null"
        :value="lesson.progressPercent"
        label="Tiến độ bài học"
      />
      <AppButton :to="`/app/lessons/${lesson.id}`">
        Vào bài học
        <ArrowRight :size="18" aria-hidden="true" />
      </AppButton>
    </div>
  </article>
</template>
