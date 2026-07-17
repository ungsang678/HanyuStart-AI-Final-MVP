<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import EmptyState from '../../components/feedback/EmptyState.vue'
import ErrorState from '../../components/feedback/ErrorState.vue'
import AppPageLoader from '../../components/feedback/AppPageLoader.vue'
import QuizProgressBar from '../../components/quiz/QuizProgressBar.vue'
import QuizQuestionCard from '../../components/quiz/QuizQuestionCard.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { ASSETS } from '../../constants/assets'
import { QUESTION_USAGE } from '../../constants/learning'
import { createQuizSubmissionId } from '../../services/firestore/quiz-service'
import { createQuizSessionQuestions } from '../../services/learning/quiz-session-randomizer'
import { useAuthStore } from '../../stores/auth.store'
import { useLearningStore } from '../../stores/learning.store'
import { useQuizStore } from '../../stores/quiz.store'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const learningStore = useLearningStore()
const quizStore = useQuizStore()
const currentIndex = ref(0)
const answers = ref({})
const pageError = ref('')
const submitError = ref('')
const isConfirmingSubmit = ref(false)
const submissionId = ref('')

const detail = computed(() => learningStore.currentLessonDetail)
const lesson = computed(() => detail.value?.lesson || null)
const quizQuestions = computed(() => (detail.value?.practiceQuestions || []).filter((question) => question.usage.includes(QUESTION_USAGE.QUIZ)))
const sessionQuizQuestions = computed(() => createQuizSessionQuestions(
  quizQuestions.value,
  submissionId.value,
))
const quiz = computed(() => ({
  id: lesson.value ? `quiz-${lesson.value.id}` : 'quiz-current-lesson',
  title: lesson.value ? `Quiz: ${lesson.value.titleVi}` : 'Quiz',
  timeLimitMinutes: Math.max(5, quizQuestions.value.length * 2),
  questions: sessionQuizQuestions.value,
}))
const currentQuestion = computed(() => quiz.value.questions[currentIndex.value])
const selectedAnswer = computed(() => currentQuestion.value ? answers.value[currentQuestion.value.id] || '' : '')
const isLoading = computed(() => learningStore.isLoadingLessonDetail)
const canSubmitCurrentAnswer = computed(() => String(selectedAnswer.value || '').trim().length > 0)
const submitState = computed(() => {
  if (quizStore.isSubmitting) return 'submitting'
  if (isConfirmingSubmit.value) return 'confirming'
  return 'answering'
})

function setAnswer(value) {
  if (!currentQuestion.value) return
  answers.value = {
    ...answers.value,
    [currentQuestion.value.id]: value,
  }
  submitError.value = ''
}

async function submitQuiz() {
  if (quizStore.isSubmitting) return
  submitError.value = ''

  const uid = authStore.profile?.uid || authStore.firebaseUser?.uid
  if (!uid) {
    submitError.value = 'Bạn cần đăng nhập để lưu kết quả quiz.'
    return
  }

  try {
    const attempt = await quizStore.submitLessonQuiz({
      uid,
      lesson: lesson.value,
      questions: quiz.value.questions,
      answers: answers.value,
      submissionId: submissionId.value,
    })

    await router.push({ name: 'quiz-results', params: { attemptId: attempt.id } })
  } catch (error) {
    submitError.value = error.message
  }
}

function submitQuestion() {
  if (!canSubmitCurrentAnswer.value || quizStore.isSubmitting) return
  if (currentIndex.value < quiz.value.questions.length - 1) { currentIndex.value += 1; return }
  isConfirmingSubmit.value = true
}

async function loadQuiz() {
  pageError.value = ''
  submitError.value = ''
  currentIndex.value = 0
  answers.value = {}
  isConfirmingSubmit.value = false

  try {
    await learningStore.fetchLessonDetail(route.params.lessonId)
    submissionId.value = createQuizSubmissionId({ lessonId: route.params.lessonId })
    answers.value = {}
    currentIndex.value = 0
  } catch (error) {
    pageError.value = error.message
  }
}

onMounted(loadQuiz)
watch(() => route.params.lessonId, loadQuiz)
</script>

<template>
  <section class="learner-page quiz-view">
    <AppPageLoader v-if="isLoading" />

    <ErrorState
      v-else-if="pageError"
      title="Không thể tải quiz"
      :description="pageError"
      primary-label="Quay lại bài học"
      :primary-to="`/app/lessons/${route.params.lessonId}`"
    />

    <template v-else-if="lesson">
      <div class="learner-page__header">
        <p class="app-eyebrow">Quiz</p>
        <h1>{{ quiz.title }}</h1>
        <p>{{ lesson.titleVi }} · {{ quiz.timeLimitMinutes }} phút · kết quả sẽ được lưu vào tiến độ học tập.</p>
      </div>

      <article
        v-if="currentQuestion"
        class="practice-card"
        data-testid="quiz-question"
        :data-question-id="currentQuestion.id"
        :data-question-type="currentQuestion.type"
        :data-question-index="currentIndex + 1"
        :data-submit-state="submitState"
      >
        <QuizProgressBar :current="currentIndex + 1" :total="quiz.questions.length" />
        <QuizQuestionCard
          :question="currentQuestion"
          :selected-answer="selectedAnswer"
          @update:selected-answer="setAnswer"
        />

        <div v-if="submitError" class="practice-feedback practice-feedback--error">
          <strong>Không thể nộp quiz</strong>
          <p>{{ submitError }}</p>
        </div>

        <section
          v-if="isConfirmingSubmit"
          class="practice-feedback"
          role="dialog"
          aria-label="Xác nhận nộp Quiz"
          data-testid="quiz-confirmation"
          :data-submit-state="submitState"
        >
          <strong>Sẵn sàng nộp Quiz?</strong>
          <p>Bạn sẽ lưu kết quả hiện tại vào tiến độ học tập.</p>
          <div class="practice-actions">
            <AppButton
              type="button"
              data-testid="quiz-confirm-submit"
              :disabled="quizStore.isSubmitting"
              @click="submitQuiz"
            >
              {{ quizStore.isSubmitting ? 'Đang nộp...' : 'Xác nhận nộp bài' }}
            </AppButton>
            <AppButton type="button" variant="secondary" :disabled="quizStore.isSubmitting" @click="isConfirmingSubmit = false">Quay lại kiểm tra</AppButton>
          </div>
        </section>

        <div v-else class="practice-actions">
          <AppButton
            type="button"
            data-testid="quiz-submit"
            :disabled="!canSubmitCurrentAnswer || quizStore.isSubmitting"
            @click="submitQuestion"
          >
            {{
              quizStore.isSubmitting
                ? 'Đang nộp...'
                : currentIndex < quiz.questions.length - 1
                  ? 'Lưu và sang câu tiếp'
                  : 'Nộp bài'
            }}
          </AppButton>
          <AppButton :to="'/app/lessons/' + lesson.id" variant="secondary">Ôn lại bài học</AppButton>
        </div>
      </article>

      <EmptyState
        v-else
        title="Bài học này chưa có câu quiz."
        description="Câu quiz sẽ xuất hiện khi bài học được cập nhật."
        :image-src="ASSETS.illustrations.emptyStateReading"
        action-label="Quay lại bài học"
        :action-to="`/app/lessons/${lesson.id}`"
      />
    </template>

    <EmptyState
      v-else
      title="Không tìm thấy bài học"
      description="Không tìm thấy bài học hoặc bài học chưa khả dụng."
      :image-src="ASSETS.illustrations.emptyStateReading"
      action-label="Xem danh sách bài học"
      action-to="/app/lessons"
    />
  </section>
</template>
