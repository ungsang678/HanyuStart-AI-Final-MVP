<script setup>
import { Clock, ChevronRight } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'

import SmartImage from '../image/SmartImage.vue'
import AppBadge from '../ui/AppBadge.vue'

defineProps({
  lesson: {
    type: Object,
    required: true,
  },
})

const statusLabels = {
  not_started: 'Chưa học',
  in_progress: 'Đang học',
  completed: 'Hoàn thành',
  published: 'Sẵn sàng',
}
</script>

<template>
  <RouterLink class="lesson-card" :to="`/app/lessons/${lesson.id}`">
    <div class="lesson-card__media">
      <SmartImage :source="lesson.coverImageSource" />
    </div>

    <div class="lesson-card__body">
      <div class="lesson-card__meta">
        <AppBadge :variant="lesson.status === 'completed' ? 'success' : 'blue'">
          {{ statusLabels[lesson.status] || statusLabels[lesson.contentStatus] || 'Sẵn sàng' }}
        </AppBadge>
        <span><Clock :size="15" aria-hidden="true" /> {{ lesson.durationMinutes || lesson.estimatedMinutes || 0 }} phút</span>
      </div>

      <div>
        <h3>{{ lesson.titleVi }}</h3>
        <p>{{ lesson.titleHanzi }} · {{ lesson.pinyin }}</p>
      </div>

      <p>{{ lesson.descriptionVi }}</p>
    </div>

    <ChevronRight class="lesson-card__chevron" :size="20" aria-hidden="true" />
  </RouterLink>
</template>