<script setup>
import { computed, onMounted, ref } from 'vue'

import EmptyState from '../../components/feedback/EmptyState.vue'
import ErrorState from '../../components/feedback/ErrorState.vue'
import AppPageLoader from '../../components/feedback/AppPageLoader.vue'
import LessonProgressCard from '../../components/learning/LessonProgressCard.vue'
import AppProgressBar from '../../components/ui/AppProgressBar.vue'
import { ASSETS } from '../../constants/assets'
import { buildWeeklyLearningActivity } from '../../services/learning/learning-activity-service'
import { useAuthStore } from '../../stores/auth.store'
import { useLearningStore } from '../../stores/learning.store'
import { useProgressStore } from '../../stores/progress.store'
import { useQuizStore } from '../../stores/quiz.store'

const authStore = useAuthStore()
const learningStore = useLearningStore()
const progressStore = useProgressStore()
const quizStore = useQuizStore()
const pageError = ref('')

const lessons = computed(() => learningStore.lessons)
const topics = computed(() => learningStore.topics)
const progressList = computed(() => progressStore.progressList)
const quizHistory = computed(() => quizStore.attempts)
const practiceHistory = computed(() => progressStore.practiceAttempts)
const isLoading = computed(() => (
  learningStore.isLoadingLessons
  || learningStore.isLoadingTopics
  || progressStore.isLoading
  || quizStore.isLoading
))
const progressByLesson = computed(() => lessons.value.map((lesson) => {
  const progress = progressStore.getProgressForLesson(lesson.id)

  return {
    lessonId: lesson.id,
    label: lesson.titleVi,
    percent: progress?.progressPercent || 0,
  }
}))
const progressByTopic = computed(() => topics.value.map((topic) => {
  const topicLessons = lessons.value.filter((lesson) => lesson.topicId === topic.id)
  const totalPercent = topicLessons.reduce((total, lesson) => {
    const progress = progressStore.getProgressForLesson(lesson.id)
    return total + (progress?.progressPercent || 0)
  }, 0)
  const percent = topicLessons.length ? Math.round(totalPercent / topicLessons.length) : 0

  return {
    topicId: topic.id,
    label: topic.titleVi,
    percent,
  }
}))
const overallProgress = computed(() => {
  if (!progressByLesson.value.length) return 0
  return Math.round(
    progressByLesson.value.reduce((total, item) => total + item.percent, 0) / progressByLesson.value.length,
  )
})
const recentActivities = computed(() => progressList.value.slice(0, 6).map((progress) => ({
  id: progress.lessonId,
  title: progress.lessonTitle || progress.lessonId,
  meta: `${progress.progressPercent}% hoàn thành · điểm tốt nhất ${progress.bestScore || 0}`,
})))
const reviewSuggestion = computed(() => {
  const nextLesson = progressByLesson.value.find((item) => item.percent < 100)

  if (!nextLesson) {
    return 'Bạn đã hoàn thành các bài hiện có. Có thể làm lại quiz để giữ nhịp ôn tập.'
  }

  if (nextLesson.percent > 0) {
    return `Tiếp tục ${nextLesson.label} để hoàn thành phần còn lại.`
  }

  return `Bắt đầu ${nextLesson.label} để mở thêm tiến độ học tập.`
})
const weeklyActivity = computed(() => buildWeeklyLearningActivity({
  quizAttempts: quizHistory.value,
  practiceAttempts: practiceHistory.value,
}))
const reviewDueCount = computed(() => Object.values(progressStore.masteryByQuestionId).filter((row) => ['weak', 'review_due'].includes(row.masteryStatus)).length)
const maxWeeklyActivity = computed(() => Math.max(1, ...weeklyActivity.value.map((item) => item.count)))

function formatDate(value) {
  if (!value) return 'Chưa có thời gian'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Chưa có thời gian'

  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

async function loadProgressData() {
  pageError.value = ''

  const uid = authStore.profile?.uid || authStore.firebaseUser?.uid
  if (!uid) {
    pageError.value = 'Bạn cần đăng nhập để xem tiến độ học tập.'
    return
  }

  try {
    await Promise.all([
      learningStore.fetchTopics(),
      learningStore.fetchLessons(),
      progressStore.fetchUserProgress(uid),
      progressStore.fetchPracticeHistory(uid),
      progressStore.fetchPracticeMastery?.(uid),
      quizStore.fetchAttempts(uid, 80),
    ])
  } catch (error) {
    pageError.value = error.message
  }
}

onMounted(loadProgressData)
</script>

<template>
  <section class="learner-page progress-view">
    <div class="learner-page__header">
      <p class="app-eyebrow">Tiến độ</p>
      <h1>Tiến độ học tập</h1>
      <p>Theo dõi tiến độ bài học, điểm quiz tốt nhất và hoạt động học tập được lưu trong tài khoản của bạn.</p>
    </div>

    <AppPageLoader v-if="isLoading && !progressByLesson.length" />

    <ErrorState
      v-else-if="pageError"
      title="Không thể tải tiến độ"
      :description="pageError"
      primary-label="Thử lại"
      primary-to="/app/progress"
    />

    <template v-else>
      <section class="learner-section progress-overview">
        <h2>Tổng quan</h2>
        <AppProgressBar :value="overallProgress" label="Hoàn thành lộ trình hiện có" />
        <p>{{ reviewSuggestion }}</p>
        <div class="usage-card"><span>Câu cần ôn</span><strong>{{ reviewDueCount }}</strong></div>
      </section>

      <div class="learner-two-column">
        <section class="learner-section">
          <div class="learner-section__head">
            <h2>Theo chủ đề</h2>
          </div>
          <div v-if="progressByTopic.length" class="progress-card-list">
            <LessonProgressCard v-for="item in progressByTopic" :key="item.topicId" :item="item" />
          </div>
          <EmptyState
            v-else
            title="Chưa có chủ đề để theo dõi."
            description="Tiến độ theo chủ đề sẽ xuất hiện khi dữ liệu học tập sẵn sàng."
            :image-src="ASSETS.illustrations.emptyStateReading"
          />
        </section>

        <section class="learner-section">
          <div class="learner-section__head">
            <h2>Theo bài học</h2>
          </div>
          <div v-if="progressByLesson.length" class="progress-card-list">
            <LessonProgressCard v-for="item in progressByLesson" :key="item.lessonId" :item="item" />
          </div>
          <EmptyState
            v-else
            title="Chưa có bài học để theo dõi."
            description="Mở kho bài học để bắt đầu tạo tiến độ."
            :image-src="ASSETS.illustrations.emptyStateReading"
          />
        </section>
      </div>

      <section class="learner-section">
        <div class="learner-section__head">
          <h2>Hoạt động tuần này</h2>
        </div>
        <div class="weekly-chart" aria-label="Biểu đồ hoạt động học theo tuần">
          <div v-for="item in weeklyActivity" :key="item.key" class="weekly-chart__bar">
            <span :style="{ height: `${Math.max(12, (item.count / maxWeeklyActivity) * 100)}%` }" />
            <strong>{{ item.count }}</strong>
            <small>{{ item.day }}</small>
          </div>
        </div>
      </section>

      <div class="learner-two-column">
        <section class="learner-section">
          <div class="learner-section__head">
            <h2>Lịch sử quiz</h2>
          </div>
          <div v-if="quizHistory.length" class="activity-list">
            <article v-for="item in quizHistory" :key="item.id" class="activity-item">
              <strong>{{ item.lessonTitle || item.lessonId }}</strong>
              <span>{{ item.score }} điểm · {{ formatDate(item.completedAt) }}</span>
            </article>
          </div>
          <EmptyState
            v-else
            title="Chưa có quiz attempt."
            description="Hoàn thành một quiz để lưu lịch sử tại đây."
            :image-src="ASSETS.illustrations.emptyStateReading"
          />
        </section>

        <section class="learner-section">
          <div class="learner-section__head">
            <h2>Nhật ký học tập</h2>
          </div>
          <div v-if="recentActivities.length" class="activity-list">
            <article v-for="activity in recentActivities" :key="activity.id" class="activity-item">
              <strong>{{ activity.title }}</strong>
              <span>{{ activity.meta }}</span>
            </article>
          </div>
          <EmptyState
            v-else
            title="Chưa có hoạt động học tập."
            description="Luyện tập hoặc làm quiz để tạo nhật ký học tập."
            :image-src="ASSETS.illustrations.emptyStateReading"
          />
        </section>
      </div>
    </template>
  </section>
</template>
