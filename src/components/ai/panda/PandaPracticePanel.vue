<script setup>
import { computed, ref, watch } from 'vue'
import { BookOpen, MessagesSquare, RefreshCw, Sparkles } from 'lucide-vue-next'

import { selectPracticeSession } from '../../../services/learning/practice-rotation-service'
import { useAuthStore } from '../../../stores/auth.store'
import { useProgressStore } from '../../../stores/progress.store'

const props = defineProps({ lessonDetail: { type: Object, default: null }, isLoading: Boolean })
const authStore = useAuthStore()
const progressStore = useProgressStore()
const selectedGoal = ref('')
const practiceSession = ref(null)
const currentIndex = ref(0)
const selectedAnswer = ref('')
const feedback = ref(null)
const saveError = ref('')
const answeredCount = ref(0)
const correctCount = ref(0)
const previousQuestionIds = ref([])

const goalDefinitions = [
  { id: 'vocabulary', label: 'Ôn từ vựng', description: 'Nhớ nghĩa và cách dùng từ đã học.', icon: BookOpen },
  { id: 'pattern', label: 'Luyện mẫu câu', description: 'Nắm vững cấu trúc câu cơ bản.', icon: Sparkles },
  { id: 'dialogue', label: 'Luyện hội thoại', description: 'Thực hành ngữ cảnh giao tiếp.', icon: MessagesSquare },
  { id: 'review', label: 'Ôn tập tổng hợp', description: 'Ưu tiên câu chưa vững và cần ôn lại.', icon: RefreshCw },
]

function isSupportedQuestion(question) {
  return question?.type === 'multiple_choice'
    && Array.isArray(question.options)
    && question.options.length >= 2
    && Boolean(question.correctAnswer)
}

const questions = computed(() => (props.lessonDetail?.practiceQuestions || []).filter(isSupportedQuestion))
const lesson = computed(() => props.lessonDetail?.lesson || null)
const lessonTitle = computed(() => lesson.value?.titleVi || 'bài học đã xuất bản gần nhất')
const masteryByQuestionId = computed(() => progressStore.masteryByQuestionId)
const goals = computed(() => goalDefinitions.map((goal) => {
  const goalQuestions = goal.id === 'review' ? questions.value : questions.value.filter((question) => question.skillType === goal.id)
  const weakCount = goalQuestions.filter((question) => masteryByQuestionId.value[question.id]?.masteryStatus === 'weak').length
  const unseenCount = goalQuestions.filter((question) => !masteryByQuestionId.value[question.id]?.totalAttempts).length
  return { ...goal, count: goalQuestions.length, weakCount, unseenCount }
}))
const activeQuestions = computed(() => practiceSession.value?.questions || [])
const currentQuestion = computed(() => activeQuestions.value[currentIndex.value] || null)
const isComplete = computed(() => Boolean(selectedGoal.value) && !currentQuestion.value)
const isSaving = computed(() => progressStore.isSaving)

async function chooseGoal(goal) {
  if (!goal.count || !lesson.value) return
  saveError.value = ''
  const uid = authStore.profile?.uid || authStore.firebaseUser?.uid
  if (uid) {
    try {
      await progressStore.fetchPracticeHistory(uid, lesson.value.id)
    } catch (error) {
      saveError.value = error.message || 'Không thể tải lịch sử luyện tập.'
      return
    }
  }
  const session = selectPracticeSession({
    questions: questions.value,
    goal: goal.id,
    masteryByQuestionId: progressStore.masteryByQuestionId,
    previousQuestionIds: previousQuestionIds.value,
  })
  selectedGoal.value = goal.id
  practiceSession.value = session
  currentIndex.value = 0
  selectedAnswer.value = ''
  feedback.value = null
  answeredCount.value = 0
  correctCount.value = 0
}

async function submitAnswer() {
  if (!currentQuestion.value || !selectedAnswer.value || feedback.value || isSaving.value) return
  const correctAnswer = Array.isArray(currentQuestion.value.correctAnswer)
    ? currentQuestion.value.correctAnswer[0]
    : currentQuestion.value.correctAnswer
  const isCorrect = selectedAnswer.value === correctAnswer
  const uid = authStore.profile?.uid || authStore.firebaseUser?.uid
  feedback.value = {
    correct: isCorrect,
    explanation: currentQuestion.value.explanationVi || 'Hãy đối chiếu lại với nội dung bài học.',
  }
  if (!uid) {
    saveError.value = 'Đăng nhập để lưu kết quả luyện tập.'
    return
  }
  try {
    await progressStore.recordPracticeAnswer({
      uid,
      lesson: lesson.value,
      questionId: currentQuestion.value.id,
      questionType: currentQuestion.value.type,
      selectedAnswer: selectedAnswer.value,
      isCorrect,
      totalPracticeQuestions: questions.value.length,
      sessionId: practiceSession.value?.sessionId,
      attemptNumber: currentIndex.value + 1,
    })
    answeredCount.value += 1
    correctCount.value += isCorrect ? 1 : 0
  } catch (error) {
    feedback.value = null
    saveError.value = error.message || 'Không thể lưu kết quả luyện tập.'
  }
}

function nextQuestion() {
  currentIndex.value += 1
  selectedAnswer.value = ''
  feedback.value = null
  saveError.value = ''
}

function resetPractice() {
  if (practiceSession.value?.questionIds?.length) previousQuestionIds.value = practiceSession.value.questionIds
  selectedGoal.value = ''
  practiceSession.value = null
  currentIndex.value = 0
  selectedAnswer.value = ''
  feedback.value = null
  saveError.value = ''
  answeredCount.value = 0
  correctCount.value = 0
}

watch(() => props.lessonDetail?.lesson?.id, resetPractice)
</script>

<template>
  <section id="panda-panel-practice" class="panda-practice" role="tabpanel" aria-labelledby="panda-mode-practice">
    <header class="panda-practice__intro">
      <div>
        <h2>Luyện tập theo bài</h2>
        <p>Chỉ dùng câu hỏi và nội dung đã xuất bản của {{ lessonTitle }}. AI bổ sung không được dùng trong phần này.</p>
      </div>
      <button v-if="selectedGoal" type="button" @click="resetPractice">Đổi mục tiêu</button>
    </header>

    <p v-if="isLoading" class="panda-practice__notice" role="status">Đang tải nội dung bài học đã xuất bản...</p>
    <p v-else-if="!lessonDetail" class="panda-practice__notice">Chưa có bài học đã xuất bản phù hợp để luyện tập.</p>

    <div v-else-if="!selectedGoal" class="panda-practice__goals">
      <button
        v-for="goal in goals"
        :key="goal.id"
        class="panda-practice__goal"
        type="button"
        :disabled="!goal.count"
        @click="chooseGoal(goal)"
      >
        <component :is="goal.icon" :size="20" aria-hidden="true" />
        <span><strong>{{ goal.label }}</strong><small>{{ goal.description }}</small></span>
        <em>{{ goal.weakCount ? `${goal.weakCount} cần ôn` : goal.unseenCount ? `${goal.unseenCount} câu mới` : `${goal.count} câu` }}</em>
      </button>
    </div>

    <section v-else-if="currentQuestion" class="panda-practice__activity">
      <header>
        <span>{{ currentIndex + 1 }} / {{ activeQuestions.length }} · {{ practiceSession?.reasonsByQuestionId?.[currentQuestion.id] || 'learning' }}</span>
        <progress :value="currentIndex + 1" :max="activeQuestions.length" />
      </header>
      <p class="panda-practice__skill">{{ currentQuestion.skillType }}</p>
      <h3>{{ currentQuestion.promptHanzi || currentQuestion.promptVi }}</h3>
      <p v-if="currentQuestion.promptVi" class="panda-practice__prompt-vi">{{ currentQuestion.promptVi }}</p>
      <p v-if="currentQuestion.promptPinyin" class="panda-practice__pinyin">{{ currentQuestion.promptPinyin }}</p>
      <div class="panda-practice__options" role="radiogroup" aria-label="Chọn đáp án">
        <button
          v-for="option in currentQuestion.options"
          :key="option"
          type="button"
          role="radio"
          :aria-checked="selectedAnswer === option"
          :class="{ 'panda-practice__option--selected': selectedAnswer === option, 'panda-practice__option--correct': feedback && option === currentQuestion.correctAnswer, 'panda-practice__option--wrong': feedback && option === selectedAnswer && !feedback.correct }"
          :disabled="Boolean(feedback)"
          @click="selectedAnswer = option"
        >{{ option }}</button>
      </div>
      <p v-if="feedback" class="panda-practice__feedback" :class="feedback.correct ? 'panda-practice__feedback--correct' : 'panda-practice__feedback--wrong'">
        <strong>{{ feedback.correct ? 'Chính xác!' : 'Chưa đúng.' }}</strong> {{ feedback.explanation }}
      </p>
      <p v-if="saveError" class="panda-practice__feedback panda-practice__feedback--wrong">{{ saveError }}</p>
      <div class="panda-practice__actions">
        <button v-if="!feedback" type="button" :disabled="!selectedAnswer || isSaving" @click="submitAnswer">{{ isSaving ? 'Đang lưu…' : 'Kiểm tra' }}</button>
        <button v-else type="button" @click="nextQuestion">{{ currentIndex + 1 < activeQuestions.length ? 'Câu tiếp theo' : 'Xem tổng kết' }}</button>
      </div>
    </section>

    <section v-else-if="isComplete" class="panda-practice__summary">
      <Sparkles :size="28" aria-hidden="true" />
      <h3>Hoàn thành mục luyện tập</h3>
      <p>Bạn đã hoàn thành {{ answeredCount }} / {{ activeQuestions.length }} câu; đúng {{ correctCount }} câu. Kết quả đã được lưu để ưu tiên câu cần ôn ở lượt sau.</p>
      <button type="button" @click="resetPractice">Chọn mục khác</button>
    </section>
  </section>
</template>

<style scoped>
.panda-practice { display: grid; gap: 14px; }
.panda-practice__intro { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: 10px; }
.panda-practice__intro h2, .panda-practice__intro p, .panda-practice__activity h3, .panda-practice__activity p, .panda-practice__summary h3, .panda-practice__summary p { margin: 0; }
.panda-practice__intro h2, .panda-practice__activity h3, .panda-practice__summary h3 { color: var(--color-ink); }
.panda-practice__intro p { margin-top: 4px; color: var(--color-muted); line-height: 1.5; }
.panda-practice__intro button { min-height: 40px; border: 1px solid var(--color-border); border-radius: var(--radius-pill); background: var(--color-surface); color: #1E63B6; padding: 8px 11px; font: inherit; font-weight: 800; cursor: pointer; }
.panda-practice__notice { margin: 0; border: 1px dashed var(--color-border); border-radius: var(--radius-md); color: var(--color-muted); padding: 14px; line-height: 1.5; }
.panda-practice__goals { display: grid; gap: 9px; }
.panda-practice__goal { display: grid; grid-template-columns: auto minmax(0,1fr) auto; min-height: 72px; align-items: center; gap: 11px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: #1E63B6; padding: 12px; text-align: left; font: inherit; cursor: pointer; }
.panda-practice__goal span { display: grid; min-width: 0; gap: 3px; }
.panda-practice__goal strong { color: var(--color-ink); }
.panda-practice__goal small { color: var(--color-muted); line-height: 1.35; }
.panda-practice__goal em { color: var(--color-muted); font-size: .76rem; font-style: normal; font-weight: 800; white-space: nowrap; }
.panda-practice__goal:disabled { cursor: not-allowed; opacity: .5; }
.panda-practice__goal:not(:disabled):hover { border-color: #1E63B6; background: var(--color-soft-blue); }
.panda-practice__activity, .panda-practice__summary { display: grid; gap: 13px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: rgba(255,253,248,.94); padding: 14px; }
.panda-practice__activity header { display: flex; align-items: center; gap: 10px; color: var(--color-muted); font-size: .8rem; font-weight: 850; }
.panda-practice__activity progress { width: 100%; height: 8px; accent-color: var(--color-success); }
.panda-practice__skill { color: #1E63B6; font-size: .75rem; font-weight: 900; text-transform: uppercase; }
.panda-practice__prompt-vi, .panda-practice__pinyin { color: var(--color-muted); line-height: 1.45; }
.panda-practice__options { display: grid; gap: 8px; }
.panda-practice__options button { min-height: 46px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: #fff; color: var(--color-ink); padding: 10px 12px; text-align: left; font: inherit; font-weight: 750; overflow-wrap: anywhere; cursor: pointer; }
.panda-practice__options .panda-practice__option--selected { border-color: #1E63B6; background: var(--color-soft-blue); }
.panda-practice__options .panda-practice__option--correct { border-color: #23714B; background: rgba(75,170,116,.14); color: #23714B; }
.panda-practice__options .panda-practice__option--wrong { border-color: #B42318; background: rgba(180,35,24,.1); color: #B42318; }
.panda-practice__feedback { border-radius: var(--radius-sm); padding: 10px; line-height: 1.45; }
.panda-practice__feedback--correct { background: rgba(75,170,116,.13); color: #23714B; }
.panda-practice__feedback--wrong { background: rgba(180,35,24,.1); color: #B42318; }
.panda-practice__actions button, .panda-practice__summary button { min-height: 44px; border: 1px solid #1E63B6; border-radius: var(--radius-md); background: #1E63B6; color: #fff; padding: 10px 14px; font: inherit; font-weight: 850; cursor: pointer; }
.panda-practice__actions button:disabled { cursor: not-allowed; opacity: .55; }
.panda-practice__summary { justify-items: start; color: #1E63B6; }
.panda-practice__summary p { color: var(--color-muted); line-height: 1.45; }
@media (max-width: 420px) { .panda-practice__goal { grid-template-columns: auto minmax(0,1fr); } .panda-practice__goal em { grid-column: 2; } .panda-practice__actions button, .panda-practice__summary button { width: 100%; } }
</style>
