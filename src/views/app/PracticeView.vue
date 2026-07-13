<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import AppPageLoader from '../../components/feedback/AppPageLoader.vue'
import EmptyState from '../../components/feedback/EmptyState.vue'
import ErrorState from '../../components/feedback/ErrorState.vue'
import ChoiceQuestion from '../../components/practice/ChoiceQuestion.vue'
import FillBlankQuestion from '../../components/practice/FillBlankQuestion.vue'
import ListeningChoiceQuestion from '../../components/practice/ListeningChoiceQuestion.vue'
import MatchingQuestion from '../../components/practice/MatchingQuestion.vue'
import SentenceOrderQuestion from '../../components/practice/SentenceOrderQuestion.vue'
import QuizProgressBar from '../../components/quiz/QuizProgressBar.vue'
import AppBadge from '../../components/ui/AppBadge.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { ASSETS } from '../../constants/assets'
import { QUESTION_USAGE } from '../../constants/learning'
import { evaluateAnswer } from '../../services/learning/answer-evaluator'
import {
  formatPracticeDuration,
  selectPracticeSession,
} from '../../services/learning/practice-rotation-service'
import {
  PRACTICE_GOAL_LABELS,
  practiceSelectionLabel,
} from '../../services/learning/practice-presentation-service'
import { useAuthStore } from '../../stores/auth.store'
import { useLearningStore } from '../../stores/learning.store'
import { useProgressStore } from '../../stores/progress.store'

const QUESTION_COMPONENTS = Object.freeze({
  multiple_choice: ChoiceQuestion,
  fill_blank: FillBlankQuestion,
  listening_choice: ListeningChoiceQuestion,
  matching: MatchingQuestion,
  sentence_order: SentenceOrderQuestion,
})
const SUPPORTED_QUESTION_TYPES = new Set(Object.keys(QUESTION_COMPONENTS))

const route = useRoute()
const authStore = useAuthStore()
const learningStore = useLearningStore()
const progressStore = useProgressStore()
const pageError = ref('')
const session = ref(null)
const started = ref(false)
const index = ref(0)
const selected = ref('')
const feedback = ref(null)
const submitState = ref('idle')
const persistenceError = ref('')
const pendingSubmission = ref(null)
const persistedSubmission = ref(null)
const done = ref(false)
const correct = ref(0)
const wrongQuestionIds = ref([])
const previousQuestionIds = ref([])
const sessionStartedAt = ref(0)
const questionStartedAt = ref(0)

const lesson = computed(() => learningStore.currentLessonDetail?.lesson || null)
const allQuestions = computed(() => (
  learningStore.currentLessonDetail?.practiceQuestions || []
).filter((question) => (
  question?.id
  && question.usage?.includes(QUESTION_USAGE.PRACTICE)
  && SUPPORTED_QUESTION_TYPES.has(question.type)
)))
const current = computed(() => session.value?.questions?.[index.value] || null)
const currentComponent = computed(() => QUESTION_COMPONENTS[current.value?.type] || ChoiceQuestion)
const hasNext = computed(() => index.value + 1 < (session.value?.questions?.length || 0))
const isLoading = computed(() => learningStore.isLoadingLessonDetail)
const isPersisting = computed(() => ['evaluating', 'persisting'].includes(submitState.value))
const hasAnswer = computed(() => {
  if (Array.isArray(selected.value)) return selected.value.length > 0
  if (selected.value && typeof selected.value === 'object') {
    const values = Object.values(selected.value)
    return values.length > 0 && values.every((value) => String(value || '').trim())
  }
  return String(selected.value || '').trim().length > 0
})
const reason = computed(() => (
  practiceSelectionLabel(session.value?.reasonsByQuestionId?.[current.value?.id])
))
const goalLabel = computed(() => (
  PRACTICE_GOAL_LABELS[session.value?.goal] || PRACTICE_GOAL_LABELS.review
))
const durationLabel = computed(() => formatPracticeDuration(session.value?.estimatedSeconds || 0))
const persistenceState = computed(() => (
  persistedSubmission.value?.committed ? 'persisted' : submitState.value
))
const masterySummary = computed(() => {
  const reasons = Object.values(session.value?.reasonsByQuestionId || {})
  const priorityCount = reasons.filter((value) => ['weak', 'review_due'].includes(value)).length
  const unseenCount = reasons.filter((value) => value === 'unseen').length
  if (priorityCount) return 'Ưu tiên ' + priorityCount + ' câu cần củng cố.'
  if (unseenCount) return 'Có ' + unseenCount + ' câu bạn chưa luyện.'
  return 'Lượt này giúp củng cố nội dung đã học.'
})
const summaryDuration = computed(() => {
  if (!sessionStartedAt.value) return durationLabel.value
  return formatPracticeDuration(Math.max(1, Math.round((Date.now() - sessionStartedAt.value) / 1000)))
})

function emptyAnswer(question) {
  if (question?.type === 'sentence_order') return []
  if (question?.type === 'matching') return {}
  return ''
}

function resetQuestionState() {
  selected.value = emptyAnswer(current.value)
  feedback.value = null
  submitState.value = 'idle'
  persistenceError.value = ''
  pendingSubmission.value = null
  persistedSubmission.value = null
  questionStartedAt.value = Date.now()
}

function prepare({ questions = allQuestions.value } = {}) {
  if (session.value?.questionIds?.length) previousQuestionIds.value = session.value.questionIds
  session.value = selectPracticeSession({
    questions,
    goal: 'review',
    masteryByQuestionId: progressStore.masteryByQuestionId,
    previousQuestionIds: previousQuestionIds.value,
  })
  index.value = 0
  done.value = false
  correct.value = 0
  wrongQuestionIds.value = []
  sessionStartedAt.value = 0
  resetQuestionState()
}

function start() {
  if (!session.value) prepare()
  started.value = true
  sessionStartedAt.value = Date.now()
  questionStartedAt.value = Date.now()
}

async function persistPendingSubmission() {
  const submission = pendingSubmission.value
  if (!submission || submitState.value === 'persisting') return

  const uid = authStore.profile?.uid || authStore.firebaseUser?.uid
  if (!uid) {
    persistenceError.value = 'Bạn cần đăng nhập lại trước khi lưu kết quả.'
    submitState.value = 'persistence_error'
    return
  }

  submitState.value = 'persisting'
  persistenceError.value = ''
  await nextTick()

  try {
    const persisted = await progressStore.recordPracticeAnswer({
      uid,
      lesson: lesson.value,
      questionId: submission.result.questionId,
      questionType: submission.result.questionType,
      selectedAnswer: submission.result.selectedAnswer,
      isCorrect: submission.result.isCorrect,
      sessionId: session.value.sessionId,
      attemptNumber: index.value + 1,
      responseTimeMs: Math.max(0, Date.now() - questionStartedAt.value),
      totalPracticeQuestions: allQuestions.value.length,
    })
    if (!persisted?.committed) throw new Error('Practice persistence did not confirm commit.')

    persistedSubmission.value = persisted
    submitState.value = 'persisted'
    if (!submission.scored) {
      if (submission.result.isCorrect) correct.value += 1
      else if (!wrongQuestionIds.value.includes(submission.result.questionId)) {
        wrongQuestionIds.value = [...wrongQuestionIds.value, submission.result.questionId]
      }
      submission.scored = true
    }
    feedback.value = {
      result: submission.result,
      ok: submission.result.isCorrect,
    }
    submitState.value = 'feedback'
  } catch {
    feedback.value = null
    persistenceError.value = 'Kết quả chưa được lưu. Vui lòng kiểm tra kết nối và thử lại.'
    submitState.value = 'persistence_error'
  }
}

async function check() {
  if (!current.value || !hasAnswer.value || feedback.value || isPersisting.value) return
  submitState.value = 'evaluating'
  pendingSubmission.value = {
    result: evaluateAnswer(current.value, selected.value),
    scored: false,
  }
  await persistPendingSubmission()
}

function next() {
  if (submitState.value !== 'feedback' || !persistedSubmission.value?.committed) return
  if (!hasNext.value) {
    done.value = true
    return
  }
  index.value += 1
  resetQuestionState()
}

function startNewSession() {
  started.value = false
  prepare()
}

function reviewWrongAnswers() {
  const wrongSet = new Set(wrongQuestionIds.value)
  const wrongQuestions = allQuestions.value.filter((question) => wrongSet.has(question.id))
  started.value = false
  prepare({ questions: wrongQuestions })
}

async function load() {
  pageError.value = ''
  started.value = false
  try {
    await learningStore.fetchLessonDetail(route.params.lessonId)
    const uid = authStore.profile?.uid || authStore.firebaseUser?.uid
    if (uid) await progressStore.fetchPracticeHistory(uid, route.params.lessonId)
    prepare()
  } catch (error) {
    pageError.value = error.message
  }
}

onMounted(load)
watch(() => route.params.lessonId, load)
</script>

<template>
  <section class="learner-page practice-view">
    <AppPageLoader v-if="isLoading" />
    <ErrorState
      v-else-if="pageError"
      title="Không thể tải luyện tập"
      :description="pageError"
      primary-label="Quay lại bài học"
      :primary-to="'/app/lessons/' + route.params.lessonId"
    />

    <template v-else-if="lesson">
      <header class="learner-page__header">
        <p class="app-eyebrow">Luyện tập theo bài</p>
        <h1>{{ lesson.titleVi }}</h1>
        <p>Luyện bằng câu hỏi đã được duyệt trong bài học.</p>
      </header>

      <section v-if="!started && session" class="practice-session-intro">
        <p class="app-eyebrow">Phiên luyện tập · {{ goalLabel }}</p>
        <h2>{{ session.questions.length }} câu · {{ durationLabel }}</h2>
        <p>{{ masterySummary }}</p>
        <p v-if="session.poolIsLimited" class="practice-session-intro__note">
          Bài này hiện có {{ session.poolSize }} câu luyện tập phù hợp. Lượt mới sẽ đảo thứ tự hoặc ôn lại nội dung cần củng cố.
        </p>
        <AppButton type="button" @click="start">Bắt đầu</AppButton>
      </section>

      <article
        v-else-if="started && current && !done"
        class="practice-card"
        data-testid="practice-question"
        :aria-busy="isPersisting"
        :data-submit-state="submitState"
        :data-persistence-state="persistenceState"
        :data-session-id="session.sessionId"
        :data-session-index="index + 1"
        :data-question-id="current.id"
        :data-question-type="current.type"
        :data-attempt-id="persistedSubmission?.attemptId || null"
      >
        <div class="practice-card__top">
          <QuizProgressBar :current="index + 1" :total="session.questions.length" />
          <AppBadge variant="neutral">{{ reason }}</AppBadge>
        </div>

        <component
          :is="currentComponent"
          :question="current"
          :selected-answer="selected"
          @update:selected-answer="selected = $event"
        />

        <div
          v-if="isPersisting"
          class="practice-persistence"
          data-testid="practice-persistence-state"
          role="status"
          aria-live="polite"
        >
          <span class="practice-persistence__spinner" aria-hidden="true" />
          <strong>Đang lưu kết quả…</strong>
          <p>Vui lòng giữ trang này mở trong giây lát.</p>
        </div>

        <div
          v-else-if="submitState === 'persistence_error'"
          class="practice-feedback practice-feedback--error"
          data-testid="practice-feedback"
          role="alert"
        >
          <strong>Chưa lưu được kết quả</strong>
          <p>{{ persistenceError }}</p>
          <div class="practice-actions">
            <AppButton type="button" @click="persistPendingSubmission">Thử lưu lại</AppButton>
            <AppButton :to="'/app/lessons/' + lesson.id" variant="secondary">Quay lại bài học</AppButton>
          </div>
        </div>

        <div
          v-else-if="feedback"
          class="practice-feedback"
          data-testid="practice-feedback"
          :class="feedback.ok ? 'practice-feedback--success' : 'practice-feedback--error'"
          role="status"
          aria-live="polite"
        >
          <strong>{{ feedback.ok ? 'Chính xác' : 'Chưa chính xác' }}</strong>
          <p>
            Bạn chọn: {{ feedback.result.selectedAnswerText }}
            · Đáp án đúng: {{ feedback.result.correctAnswerText }}
          </p>
          <p>{{ feedback.result.explanationVi }}</p>
        </div>

        <div class="practice-actions">
          <AppButton
            v-if="submitState === 'idle'"
            type="button"
            data-testid="practice-submit"
            :disabled="!hasAnswer"
            @click="check"
          >
            Kiểm tra đáp án
          </AppButton>
          <AppButton
            v-else-if="submitState === 'feedback'"
            type="button"
            @click="next"
          >
            {{ hasNext ? 'Câu tiếp theo' : 'Xem tổng kết' }}
          </AppButton>
          <AppButton
            v-if="submitState !== 'persistence_error'"
            :to="'/app/lessons/' + lesson.id"
            variant="secondary"
          >
            Quay lại bài học
          </AppButton>
        </div>
      </article>

      <section v-else-if="done" class="practice-session-summary">
        <p class="app-eyebrow">Hoàn thành lượt luyện</p>
        <h2>{{ correct }}/{{ session.questions.length }} câu đúng</h2>
        <p>{{ session.questions.length - correct }} câu cần ôn · Thời gian {{ summaryDuration }}</p>
        <div class="practice-actions">
          <AppButton
            v-if="wrongQuestionIds.length"
            type="button"
            @click="reviewWrongAnswers"
          >
            Ôn câu sai
          </AppButton>
          <AppButton type="button" variant="secondary" @click="startNewSession">
            Luyện lượt mới
          </AppButton>
          <AppButton :to="'/app/lessons/' + lesson.id" variant="secondary">
            Quay lại bài học
          </AppButton>
        </div>
      </section>

      <EmptyState
        v-else
        title="Bài học này chưa có câu luyện tập."
        description="Câu hỏi sẽ xuất hiện khi bài học được cập nhật."
        :image-src="ASSETS.illustrations.emptyStateReading"
      />
    </template>

    <EmptyState
      v-else
      title="Không tìm thấy bài học"
      description="Bài học chưa khả dụng."
      :image-src="ASSETS.illustrations.emptyStateReading"
    />
  </section>
</template>

<style scoped>
.practice-view {
  display: grid;
  gap: 16px;
}

.practice-session-intro,
.practice-session-summary {
  display: grid;
  gap: 12px;
  padding: 20px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-soft-blue);
}

.practice-session-intro h2,
.practice-session-intro p,
.practice-session-summary h2,
.practice-session-summary p {
  margin: 0;
}

.practice-session-intro p:not(.app-eyebrow),
.practice-session-summary p:not(.app-eyebrow) {
  color: var(--color-muted);
  line-height: 1.5;
}

.practice-session-intro__note {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--color-surface);
}

.practice-card__top {
  display: grid;
  gap: 10px;
}

.practice-persistence {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 4px 10px;
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-soft-blue);
}

.practice-persistence p {
  grid-column: 2;
  margin: 0;
  color: var(--color-muted);
}

.practice-persistence__spinner {
  grid-row: 1 / 3;
  width: 22px;
  height: 22px;
  border: 3px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: practice-spin 700ms linear infinite;
}

@keyframes practice-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .practice-persistence__spinner {
    animation: none;
  }
}
</style>
