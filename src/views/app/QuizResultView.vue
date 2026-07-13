<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import EmptyState from '../../components/feedback/EmptyState.vue'
import ErrorState from '../../components/feedback/ErrorState.vue'
import AppPageLoader from '../../components/feedback/AppPageLoader.vue'
import AnswerExplanationList from '../../components/quiz/AnswerExplanationList.vue'
import QuizResultSummary from '../../components/quiz/QuizResultSummary.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { ASSETS } from '../../constants/assets'
import { useAuthStore } from '../../stores/auth.store'
import { useQuizStore } from '../../stores/quiz.store'
import { useProgressStore } from '../../stores/progress.store'

const route = useRoute()
const authStore = useAuthStore()
const quizStore = useQuizStore()
const progressStore = useProgressStore()
const pageError = ref('')

const attempt = computed(() => quizStore.currentAttempt)
const isLoading = computed(() => quizStore.isLoading)
const summary = computed(() => {
  const score = attempt.value?.score || 0

  if (score >= 90) {
    return {
      title: 'Bạn đã nắm rất tốt bài quiz này.',
      recommendation: 'Có thể chuyển sang bài tiếp theo hoặc làm lại sau để giữ nhịp ôn tập.',
    }
  }

  if (score >= 70) {
    return {
      title: 'Bạn đã hoàn thành tốt phần chính.',
      recommendation: 'Ôn lại các câu cần sửa rồi làm lại quiz để nâng bestScore.',
    }
  }

  return {
    title: 'Bạn cần ôn lại bài học trước khi đi tiếp.',
    recommendation: 'Xem lại phần từ vựng, mẫu câu và luyện tập thêm trước khi làm lại quiz.',
  }
})
const bestScore = computed(() => progressStore.getProgressForLesson(attempt.value?.lessonId)?.bestScore || attempt.value?.score || 0)
const explanationQuestions = computed(() => (attempt.value?.answers || []).filter((answer) => !answer.isCorrect).map((answer) => ({
  id: answer.questionId,
  promptVi: answer.promptVi,
  promptHanzi: answer.promptHanzi,
  promptDisplayText: answer.promptDisplayText,
  correctAnswer: answer.correctAnswer,
  explanationVi: answer.explanationVi,
})))

async function loadAttempt() {
  pageError.value = ''

  const uid = authStore.profile?.uid || authStore.firebaseUser?.uid
  if (!uid) {
    pageError.value = 'Bạn cần đăng nhập để xem kết quả quiz.'
    return
  }

  try {
    const loadedAttempt = await quizStore.fetchAttempt(uid, route.params.attemptId)
    if (loadedAttempt?.lessonId) await progressStore.fetchLessonProgress(uid, loadedAttempt.lessonId)
  } catch (error) {
    pageError.value = error.message
  }
}

onMounted(loadAttempt)
watch(() => route.params.attemptId, loadAttempt)
</script>

<template>
  <section class="learner-page quiz-result-view">
    <AppPageLoader v-if="isLoading" />

    <ErrorState
      v-else-if="pageError"
      title="Không thể tải kết quả quiz"
      :description="pageError"
      primary-label="Xem tiến độ"
      primary-to="/app/progress"
    />

    <template v-else-if="attempt">
      <QuizResultSummary :attempt="attempt" :summary="summary" :best-score="bestScore" />

      <div class="result-cta-row">
        <AppButton :to="`/app/lessons/${attempt.lessonId}`">Ôn câu sai</AppButton>
        <AppButton :to="`/app/quiz/${attempt.lessonId}`" variant="secondary">Làm lại quiz</AppButton>
        <AppButton to="/app/progress" variant="secondary">Xem tiến độ</AppButton>
      </div>

      <section class="learner-section">
        <div class="learner-section__head">
          <h2>Câu cần ôn</h2>
        </div>
        <AnswerExplanationList :questions="explanationQuestions" :answers="attempt.answers" />
      </section>
    </template>

    <EmptyState
      v-else
      title="Không tìm thấy kết quả quiz"
      description="Kết quả có thể đã bị thiếu hoặc bạn không có quyền xem attempt này."
      :image-src="ASSETS.illustrations.emptyStateReading"
      action-label="Xem tiến độ"
      action-to="/app/progress"
    />
  </section>
</template>
