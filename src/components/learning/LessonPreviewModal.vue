<script setup>
import { computed } from 'vue'

import { useAuthStore } from '../../stores/auth.store'
import AppButton from '../ui/AppButton.vue'
import AppModal from '../ui/AppModal.vue'

const props = defineProps({
  lesson: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['close'])
const authStore = useAuthStore()

const isOpen = computed(() => Boolean(props.lesson))
const lessonRoute = computed(() => `/app/lessons/${props.lesson?.id || 'lesson-greetings-basic'}`)
const ctaLabel = computed(() => {
  if (authStore.isAppReady && authStore.isBlocked) return 'Tài khoản đang bị giới hạn'
  if (authStore.isAppReady && authStore.isActive) return 'Vào học ngay'
  return 'Đăng ký học bài này'
})
const ctaTarget = computed(() => {
  if (authStore.isAppReady && authStore.isBlocked) return '/unauthorized'
  if (authStore.isAppReady && authStore.isActive) return lessonRoute.value
  return '/register'
})
</script>

<template>
  <AppModal
    :open="isOpen"
    :title="lesson?.title || 'Xem trước bài học'"
    :description="lesson?.summary || 'Xem nhanh nội dung bài học nhập môn.'"
    @close="emit('close')"
  >
    <div v-if="lesson" class="lesson-preview-modal">
      <div class="lesson-preview-modal__title">
        <strong>{{ lesson.hanzi }}</strong>
        <span>{{ lesson.pinyin }}</span>
        <p>{{ lesson.meta }}</p>
      </div>

      <section>
        <h3>Bạn sẽ học</h3>
        <ul>
          <li v-for="item in lesson.learnItems" :key="item">{{ item }}</li>
        </ul>
      </section>
    </div>

    <template #footer>
      <AppButton type="button" variant="secondary" @click="emit('close')">Đóng</AppButton>
      <AppButton :to="ctaTarget" @click="emit('close')">{{ ctaLabel }}</AppButton>
    </template>
  </AppModal>
</template>