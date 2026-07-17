<script setup>
import { computed, onMounted, ref } from 'vue'
import { Bot, Sparkles } from 'lucide-vue-next'

import EmptyState from '../../components/feedback/EmptyState.vue'
import ErrorState from '../../components/feedback/ErrorState.vue'
import AppPageLoader from '../../components/feedback/AppPageLoader.vue'
import LessonCard from '../../components/learning/LessonCard.vue'
import LessonContinueCard from '../../components/learning/LessonContinueCard.vue'
import AppAssetIcon from '../../components/ui/AppAssetIcon.vue'
import AppBadge from '../../components/ui/AppBadge.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppProgressBar from '../../components/ui/AppProgressBar.vue'
import { ASSETS } from '../../constants/assets'
import { getPandaRuntimeEnvironment } from '../../services/ai/hanyu-panda/panda-contract'
import { requestDailyStudyTip } from '../../services/ai/hanyu-panda/providers/ai-study-tip-provider'
import { resolveDailyStudyTip } from '../../services/learning/daily-study-tip-service'
import { useAuthStore } from '../../stores/auth.store'
import { useLearningStore } from '../../stores/learning.store'
import { useProgressStore } from '../../stores/progress.store'
import { useQuizStore } from '../../stores/quiz.store'

const authStore = useAuthStore()
const learningStore = useLearningStore()
const progressStore = useProgressStore()
const quizStore = useQuizStore()
const pageError = ref('')
const studyTip = ref(null)
const studyTipLoading = ref(false)

const learnerName = computed(() => authStore.profile?.fullName || authStore.user?.displayName || 'Học viên')
const recommendedLessons = computed(() => learningStore.recommendedLessons)
const availableTopics = computed(() => learningStore.topics.slice(0, 4))
const isLoading = computed(() => (
  learningStore.isLoadingLessons || learningStore.isLoadingTopics || progressStore.isLoading
) && recommendedLessons.value.length === 0 && availableTopics.value.length === 0)

function withProgress(lesson) {
  const progress = progressStore.getProgressForLesson(lesson.id)

  return {
    ...lesson,
    status: progress?.status || lesson.status,
    progressPercent: progress?.progressPercent || 0,
    bestScore: progress?.bestScore || 0,
  }
}

const lessonsWithProgress = computed(() => learningStore.lessons.map(withProgress))
const suggestedLessons = computed(() => recommendedLessons.value.slice(1).map(withProgress))
const continueLesson = computed(() => (
  lessonsWithProgress.value.find((lesson) => lesson.progressPercent > 0 && lesson.progressPercent < 100)
  || (recommendedLessons.value[0] ? withProgress(recommendedLessons.value[0]) : null)
))
const quickPracticeRoute = computed(() => continueLesson.value ? `/app/practice/${continueLesson.value.id}` : '/app/lessons')
const overallProgress = computed(() => {
  if (!lessonsWithProgress.value.length) return 0

  return Math.round(
    lessonsWithProgress.value.reduce((total, lesson) => total + lesson.progressPercent, 0) / lessonsWithProgress.value.length,
  )
})
const completedLessons = computed(() => lessonsWithProgress.value.filter((lesson) => lesson.progressPercent >= 100).length)
const startedLessons = computed(() => lessonsWithProgress.value.filter((lesson) => lesson.progressPercent > 0).length)
const bestScore = computed(() => Math.max(0, ...progressStore.progressList.map((progress) => progress.bestScore || 0)))
const reviewDueCount = computed(() => Object.values(progressStore.masteryByQuestionId).filter((row) => ['weak', 'review_due'].includes(row.masteryStatus)).length)
const latestQuiz = computed(() => quizStore.attempts[0] || null)
const reviewRecommendation = computed(() => {
  if (reviewDueCount.value) return `Bạn nên ôn lại ${continueLesson.value?.titleVi || 'bài đang học'} vì có ${reviewDueCount.value} câu cần củng cố.`
  if (latestQuiz.value && latestQuiz.value.score < 70) return `Hãy xem lại ${latestQuiz.value.lessonTitle || 'bài học gần nhất'} trước khi làm lại Quiz.`
  return continueLesson.value ? `Tiếp tục ${continueLesson.value.titleVi} để giữ nhịp học.` : 'Chọn một bài học để bắt đầu hành trình của bạn.'
})

const studyTipBadgeLabel = computed(() => {
  if (studyTipLoading.value) return 'Đang phân tích tiến độ'
  if (studyTip.value?.telemetry?.externalAiUsed && studyTip.value?.telemetry?.status === 'success') {
    return 'AI cá nhân hóa'
  }
  if (studyTip.value?.fallbackUsed || studyTip.value?.telemetry?.status === 'fallback') {
    return 'Panda Coach an toàn'
  }
  return 'Theo tiến độ của bạn'
})

const studyTipRoute = computed(() => {
  const data = studyTip.value?.data
  if (!data) return '/app/progress'
  if (data.actionType === 'open_practice') return '/app/practice/' + data.targetId
  if (data.actionType === 'open_quiz') return '/app/quiz/' + data.targetId
  if (data.actionType === 'open_lesson') return '/app/lessons/' + data.targetId
  return '/app/progress'
})

const quickActions = computed(() => [
  { label: 'Xem bài học', to: '/app/lessons', icon: ASSETS.icons.nav.lessons },
  { label: 'Luyện tập', to: quickPracticeRoute.value, icon: ASSETS.icons.nav.practice },
  { label: 'Hỏi Hanyu Panda', to: '/app/ai', icon: ASSETS.icons.nav.aiTutor },
])

const aiSuggestion = {
  description: 'Nhận gợi ý ôn tập và nhắc lại kiến thức theo bài học bạn đang học.',
}

async function loadDailyStudyTip(uid) {
  studyTipLoading.value = true
  try {
    studyTip.value = await resolveDailyStudyTip({
      uid,
      environment: getPandaRuntimeEnvironment(),
      learningData: {
        lessons: learningStore.lessons,
        progressList: progressStore.progressList,
        masteryRows: Object.values(progressStore.masteryByQuestionId),
        practiceAttempts: progressStore.practiceAttempts,
        quizAttempts: quizStore.attempts,
      },
      requestTip: requestDailyStudyTip,
    })
  } finally {
    studyTipLoading.value = false
  }
}

async function loadHomeData() {
  pageError.value = ''

  const uid = authStore.profile?.uid || authStore.firebaseUser?.uid
  if (!uid) {
    pageError.value = 'Bạn cần đăng nhập để tải không gian học tập.'
    return
  }

  try {
    await Promise.all([
      learningStore.fetchRecommendedLessons(3),
      learningStore.fetchLessons(),
      learningStore.fetchTopics(),
      progressStore.fetchUserProgress(uid),
      progressStore.fetchPracticeHistory(uid),
      quizStore.fetchAttempts(uid, 10),
    ])
    await loadDailyStudyTip(uid)
  } catch (error) {
    pageError.value = error.message
  }
}

onMounted(loadHomeData)
</script>

<template>
  <section class="learner-page user-home-view">
    <div class="learner-page__header learner-page__header--split">
      <div>
        <AppBadge variant="blue">Không gian học tập</AppBadge>
        <h1>Xin chào, {{ learnerName }}</h1>
        <p>Chọn bài học phù hợp và tiếp tục xây nền tiếng Trung cơ bản theo từng bước nhỏ.</p>
      </div>
      <AppButton to="/app/lessons">Bắt đầu học</AppButton>
    </div>

    <AppPageLoader v-if="isLoading" />

    <ErrorState
      v-else-if="pageError"
      title="Không thể tải dữ liệu học tập"
      :description="pageError"
      primary-label="Thử lại"
      primary-to="/app/home"
    />

    <template v-else>
      <LessonContinueCard v-if="continueLesson" :lesson="continueLesson" />
      <EmptyState
        v-else
        title="Chưa có bài học khả dụng."
        description="Bạn có thể quay lại sau hoặc mở danh sách bài học để kiểm tra nội dung mới."
        :image-src="ASSETS.illustrations.emptyStateReading"
        action-label="Xem kho bài học"
        action-to="/app/lessons"
      />

      <section class="learner-section progress-overview">
        <div class="learner-section__head">
          <h2>Tiến độ của bạn</h2>
          <AppButton to="/app/progress" variant="ghost" size="sm">Xem chi tiết</AppButton>
        </div>
        <AppProgressBar :value="overallProgress" label="Hoàn thành lộ trình hiện có" />
        <div class="stat-grid">
          <article class="stat-card">
            <strong>{{ startedLessons }}</strong>
            <span>bài đã bắt đầu</span>
          </article>
          <article class="stat-card">
            <strong>{{ completedLessons }}</strong>
            <span>bài hoàn thành</span>
          </article>
          <article class="stat-card">
            <strong>{{ bestScore }}</strong>
            <span>Điểm Quiz tốt nhất</span>
          </article>
          <article class="stat-card">
            <strong>{{ reviewDueCount }}</strong>
            <span>câu cần ôn</span>
          </article>
        </div>
      </section>

      <section class="learner-section">
        <div class="learner-section__head">
          <h2>Hành động nhanh</h2>
        </div>
        <div class="quick-action-grid">
          <AppButton v-for="action in quickActions" :key="action.label" :to="action.to" variant="secondary">
            <AppAssetIcon :src="action.icon" :alt="action.label" size="sm" variant="plain" />
            {{ action.label }}
          </AppButton>
        </div>
      </section>

      <section class="learner-section">
        <div class="learner-section__head">
          <h2>Bài học gợi ý</h2>
          <AppButton to="/app/lessons" variant="ghost" size="sm">Xem tất cả</AppButton>
        </div>
        <div v-if="suggestedLessons.length" class="lesson-grid">
          <LessonCard v-for="lesson in suggestedLessons" :key="lesson.id" :lesson="lesson" />
        </div>
        <EmptyState
          v-else
          title="Chưa có thêm bài học gợi ý."
          description="Mở kho bài học để xem toàn bộ nội dung đang khả dụng."
          :image-src="ASSETS.illustrations.emptyStateReading"
          action-label="Xem kho bài học"
          action-to="/app/lessons"
        />
      </section>

      <div class="learner-two-column">
        <section class="learner-section">
          <div class="learner-section__head">
            <h2>Chủ đề khả dụng</h2>
          </div>
          <div v-if="availableTopics.length" class="activity-list">
            <article v-for="topic in availableTopics" :key="topic.id" class="activity-item">
              <strong>{{ topic.titleVi }}</strong>
              <span>{{ topic.descriptionVi }}</span>
            </article>
          </div>
          <EmptyState
            v-else
            title="Chưa có chủ đề khả dụng."
            description="Các chủ đề học tập sẽ xuất hiện tại đây khi sẵn sàng."
            :image-src="ASSETS.illustrations.emptyStateReading"
          />
        </section>

        <section class="learner-section ai-suggestion-card">
          <div>
            <Sparkles :size="24" aria-hidden="true" />
            <h2>Gợi ý Hanyu Panda</h2>
            <p>{{ aiSuggestion.description }}</p>
          </div>
          <AppButton to="/app/ai" variant="secondary">
            <Bot :size="18" aria-hidden="true" />
            Mở Hanyu Panda
          </AppButton>
        </section>
      </div>

      <section
        class="learner-section daily-study-tip"
        :data-facts-hash="studyTip?.factsHash || null"
        :data-cache-hit="studyTip?.cacheHit ? 'true' : 'false'"
      >
        <div class="learner-section__head">
          <h2>{{ studyTip?.data?.title || 'Gợi ý của Hanyu Panda' }}</h2>
          <AppBadge variant="neutral">{{ studyTipBadgeLabel }}</AppBadge>
        </div>
        <p v-if="studyTipLoading" role="status" aria-live="polite">Đang chuẩn bị gợi ý học phù hợp…</p>
        <article v-else-if="studyTip?.data" class="daily-study-tip__card">
          <span class="daily-study-tip__coach-label">
            <Sparkles :size="16" aria-hidden="true" />
            Panda Coach
          </span>
          <strong>{{ studyTip.data.tipVi }}</strong>
          <p>{{ studyTip.data.reasonVi }}</p>
          <AppButton :to="studyTipRoute" variant="secondary">
            {{ studyTip.data.actionLabel }}
          </AppButton>
        </article>
      </section>
    </template>
  </section>
</template>

<style scoped>

.daily-study-tip__coach-label {
  display: inline-flex;
  width: fit-content;
  align-items: center;
  gap: 6px;
  color: #1e63b6;
  font-size: 0.78rem;
  font-weight: 850;
  letter-spacing: 0.02em;
}
.daily-study-tip__card {
  display: grid;
  gap: 10px;
  padding: 16px;
  border: 1px solid rgba(30, 99, 182, .22);
  border-radius: var(--radius-md);
  background: var(--color-soft-blue);
}

.daily-study-tip__card strong,
.daily-study-tip__card p {
  margin: 0;
  overflow-wrap: anywhere;
}

.daily-study-tip__card p {
  color: var(--color-muted);
  line-height: 1.5;
}

.daily-study-tip__card :deep(.app-button) {
  width: fit-content;
  min-height: 44px;
}

@media (max-width: 520px) {
  .daily-study-tip__card :deep(.app-button) {
    width: 100%;
  }
}
</style>
