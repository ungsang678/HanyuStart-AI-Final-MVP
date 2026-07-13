<script setup>
import { computed, onMounted, ref } from 'vue'

import EmptyState from '../../components/feedback/EmptyState.vue'
import ErrorState from '../../components/feedback/ErrorState.vue'
import AppPageLoader from '../../components/feedback/AppPageLoader.vue'
import LessonCard from '../../components/learning/LessonCard.vue'
import TopicFilterTabs from '../../components/learning/TopicFilterTabs.vue'
import AppInput from '../../components/ui/AppInput.vue'
import { ASSETS } from '../../constants/assets'
import { useLearningStore } from '../../stores/learning.store'

const learningStore = useLearningStore()
const activeTopic = ref('all')
const searchTerm = ref('')
const pageError = ref('')

const isLoading = computed(() => (learningStore.isLoadingTopics || learningStore.isLoadingLessons) && !learningStore.hasLessons)
const filteredLessons = computed(() => {
  const normalizedSearch = searchTerm.value.trim().toLowerCase()

  return learningStore.lessons.filter((lesson) => {
    const matchesTopic = activeTopic.value === 'all' || lesson.topicId === activeTopic.value
    const searchableText = `${lesson.titleVi} ${lesson.titleHanzi} ${lesson.pinyin} ${lesson.descriptionVi}`.toLowerCase()
    return matchesTopic && (!normalizedSearch || searchableText.includes(normalizedSearch))
  })
})

async function loadLessonsPage() {
  pageError.value = ''

  try {
    await Promise.all([
      learningStore.fetchTopics(),
      learningStore.fetchLessons(),
    ])
  } catch (error) {
    pageError.value = error.message
  }
}

onMounted(loadLessonsPage)
</script>

<template>
  <section class="learner-page lessons-view">
    <div class="learner-page__header">
      <p class="app-eyebrow">Kho bài học</p>
      <h1>Bài học tiếng Trung cơ bản</h1>
      <p>Chọn chủ đề và mở bài học phù hợp với trình độ nhập môn.</p>
    </div>

    <AppPageLoader v-if="isLoading" />

    <ErrorState
      v-else-if="pageError"
      title="Không thể tải kho bài học"
      :description="pageError"
      primary-label="Thử lại"
      primary-to="/app/lessons"
    />

    <template v-else>
      <div class="lesson-filter-panel">
        <TopicFilterTabs v-model="activeTopic" :topics="learningStore.topics" />
        <AppInput
          id="lesson-search"
          v-model="searchTerm"
          label="Tìm bài học"
          placeholder="Tìm theo tên, pinyin hoặc mô tả"
        />
      </div>

      <div v-if="filteredLessons.length" class="lesson-grid lesson-grid--wide">
        <LessonCard v-for="lesson in filteredLessons" :key="lesson.id" :lesson="lesson" />
      </div>

      <EmptyState
        v-else-if="learningStore.lessons.length === 0"
        title="Chưa có bài học khả dụng."
        description="Khi có nội dung mới, danh sách bài học sẽ hiển thị tại đây."
        :image-src="ASSETS.illustrations.emptyStateReading"
      />

      <EmptyState
        v-else
        title="Chưa tìm thấy bài học"
        description="Thử đổi chủ đề hoặc từ khóa tìm kiếm."
        :image-src="ASSETS.illustrations.emptyStateReading"
      />
    </template>
  </section>
</template>