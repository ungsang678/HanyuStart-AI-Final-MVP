<script setup>
import { computed, ref } from 'vue'

import AppButton from '../../ui/AppButton.vue'
import {
  QUESTION_SKILL_TYPE_LABELS,
  QUESTION_SKILL_TYPE_OPTIONS,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPE_OPTIONS,
  QUESTION_USAGE,
  QUESTION_USAGE_LABELS,
  QUESTION_USAGE_OPTIONS,
} from '../../../constants/learning'

const props = defineProps({
  questions: {
    type: Array,
    default: () => [],
  },
  isLoading: {
    type: Boolean,
    default: false,
  },
  pendingItemId: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['create', 'edit', 'duplicate', 'delete'])

const searchTerm = ref('')
const typeFilter = ref('')
const usageFilter = ref('')
const skillFilter = ref('')

function normalizedText(value) {
  return String(value || '').normalize('NFC').toLocaleLowerCase('vi')
}

const sortedQuestions = computed(() => [...props.questions].sort((left, right) => {
  const orderDifference = Number(left.sortOrder || 0) - Number(right.sortOrder || 0)
  if (orderDifference !== 0) return orderDifference
  return String(left.id || '').localeCompare(String(right.id || ''))
}))

const filteredQuestions = computed(() => {
  const query = normalizedText(searchTerm.value).trim()

  return sortedQuestions.value.filter((question) => {
    if (typeFilter.value && question.type !== typeFilter.value) return false
    if (skillFilter.value && question.skillType !== skillFilter.value) return false
    if (usageFilter.value && !question.usage?.includes(usageFilter.value)) return false

    if (!query) return true

    return [
      question.promptVi,
      question.promptHanzi,
      question.promptPinyin,
      question.explanationVi,
      ...(Array.isArray(question.options) ? question.options : []),
    ].some((value) => normalizedText(value).includes(query))
  })
})

const statistics = computed(() => ({
  total: props.questions.length,
  practice: props.questions.filter((question) => question.usage?.includes(QUESTION_USAGE.PRACTICE)).length,
  quiz: props.questions.filter((question) => question.usage?.includes(QUESTION_USAGE.QUIZ)).length,
}))

function answerText(question) {
  if (Array.isArray(question.correctAnswer)) return question.correctAnswer.join(' ')
  return question.correctAnswer || 'Chưa thiết lập'
}

function optionCountText(question) {
  const count = Array.isArray(question.options) ? question.options.length : 0
  if (question.type === 'fill_blank') return 'Đáp án nhập tự do'
  if (question.type === 'sentence_order') return `${count} thành phần`
  return `${count} lựa chọn`
}

function hasQuestionWarning(question) {
  if (!question.promptVi) return true
  if (!Array.isArray(question.usage) || question.usage.length === 0) return true
  if (!question.explanationVi) return true

  if (['multiple_choice', 'listening_choice'].includes(question.type)) {
    const options = Array.isArray(question.options) ? question.options : []
    const normalizedAnswer = normalizedText(question.correctAnswer).trim()
    const includesAnswer = options.some(
      (option) => normalizedText(option).trim() === normalizedAnswer,
    )

    return options.length < 2 || !normalizedAnswer || !includesAnswer
  }

  if (question.type === 'fill_blank') return !question.correctAnswer
  if (question.type === 'sentence_order') {
    return !Array.isArray(question.correctAnswer) || question.correctAnswer.length < 2
  }

  return false
}
</script>

<template>
  <section class="lesson-question-list">
    <header class="lesson-question-list__header">
      <div>
        <h2>Câu hỏi luyện tập &amp; Quiz</h2>
        <p>Tạo và kiểm tra câu hỏi theo đúng loại, kỹ năng và phạm vi sử dụng.</p>
      </div>
      <AppButton type="button" size="sm" @click="emit('create')">Thêm câu hỏi</AppButton>
    </header>

    <div class="lesson-question-list__stats" aria-label="Thống kê câu hỏi">
      <span><strong>{{ statistics.total }}</strong> Tất cả</span>
      <span><strong>{{ statistics.practice }}</strong> Luyện tập</span>
      <span><strong>{{ statistics.quiz }}</strong> Quiz</span>
    </div>

    <div class="lesson-question-list__filters">
      <label class="lesson-question-list__search">
        <span class="sr-only">Tìm kiếm câu hỏi</span>
        <input v-model="searchTerm" type="search" placeholder="Tìm theo nội dung, chữ Hán hoặc đáp án..." />
      </label>

      <label>
        <span class="sr-only">Lọc theo loại</span>
        <select v-model="typeFilter">
          <option value="">Tất cả loại câu hỏi</option>
          <option v-for="option in QUESTION_TYPE_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>

      <label>
        <span class="sr-only">Lọc theo phạm vi</span>
        <select v-model="usageFilter">
          <option value="">Mọi phạm vi</option>
          <option v-for="option in QUESTION_USAGE_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>

      <label>
        <span class="sr-only">Lọc theo kỹ năng</span>
        <select v-model="skillFilter">
          <option value="">Mọi kỹ năng</option>
          <option v-for="option in QUESTION_SKILL_TYPE_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>
    </div>

    <p v-if="isLoading" class="lesson-question-list__state" role="status">Đang tải câu hỏi...</p>

    <div v-else-if="filteredQuestions.length" class="lesson-question-list__items">
      <article
        v-for="question in filteredQuestions"
        :key="question.id"
        class="lesson-question-row"
        :class="{ 'is-pending': pendingItemId === question.id }"
      >
        <div class="lesson-question-row__order" :title="`Thứ tự mặc định ${question.sortOrder}`">
          {{ question.sortOrder || '—' }}
        </div>

        <div class="lesson-question-row__content">
          <div class="lesson-question-row__title-line">
            <h3>{{ question.promptVi || 'Câu hỏi chưa có nội dung' }}</h3>
            <span v-if="hasQuestionWarning(question)" class="lesson-question-row__warning">
              Cần kiểm tra
            </span>
          </div>

          <p v-if="question.promptHanzi || question.promptPinyin" class="lesson-question-row__chinese">
            {{ question.promptHanzi }}
            <span v-if="question.promptPinyin">[{{ question.promptPinyin }}]</span>
          </p>

          <div class="lesson-question-row__badges">
            <span>{{ QUESTION_TYPE_LABELS[question.type] || question.type }}</span>
            <span>{{ QUESTION_SKILL_TYPE_LABELS[question.skillType] || question.skillType }}</span>
            <span
              v-for="usage in question.usage"
              :key="usage"
              class="lesson-question-row__badge lesson-question-row__badge--usage"
            >
              {{ QUESTION_USAGE_LABELS[usage] || usage }}
            </span>
          </div>

          <div class="lesson-question-row__meta">
            <span>{{ optionCountText(question) }}</span>
            <span>Đáp án: <strong>{{ answerText(question) }}</strong></span>
            <span>{{ question.explanationVi ? 'Đã có giải thích' : 'Chưa có giải thích' }}</span>
            <span v-if="question.imageSource">Có hình minh họa</span>
          </div>
        </div>

        <div class="lesson-question-row__actions">
          <button type="button" :disabled="Boolean(pendingItemId)" @click="emit('edit', question)">
            Chỉnh sửa
          </button>
          <button type="button" :disabled="Boolean(pendingItemId)" @click="emit('duplicate', question)">
            Nhân bản
          </button>
          <button
            type="button"
            class="is-danger"
            :disabled="Boolean(pendingItemId)"
            @click="emit('delete', question)"
          >
            Xóa
          </button>
        </div>
      </article>
    </div>

    <div v-else class="lesson-question-list__empty">
      <strong>{{ questions.length ? 'Không tìm thấy câu hỏi phù hợp.' : 'Bài học chưa có câu hỏi.' }}</strong>
      <p>
        {{ questions.length
          ? 'Hãy thay đổi bộ lọc hoặc từ khóa tìm kiếm.'
          : 'Thêm câu hỏi đầu tiên để dùng trong Luyện tập hoặc Quiz.' }}
      </p>
      <AppButton v-if="!questions.length" type="button" size="sm" @click="emit('create')">
        Thêm câu hỏi đầu tiên
      </AppButton>
    </div>
  </section>
</template>

<style scoped>
.lesson-question-list {
  display: grid;
  gap: 18px;
}

.lesson-question-list__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
}

.lesson-question-list__header h2 {
  margin: 0 0 5px;
  font-size: 1.12rem;
}

.lesson-question-list__header p {
  margin: 0;
  color: #667b90;
}

.lesson-question-list__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.lesson-question-list__stats span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border: 1px solid #d3e5f5;
  border-radius: 999px;
  background: #f8fbff;
  color: #506a82;
  font-size: 0.82rem;
}

.lesson-question-list__stats strong {
  color: #1e66ad;
}

.lesson-question-list__filters {
  display: grid;
  grid-template-columns: minmax(260px, 1.4fr) repeat(3, minmax(150px, 0.7fr));
  gap: 10px;
}

.lesson-question-list__filters input,
.lesson-question-list__filters select {
  width: 100%;
  min-height: 42px;
  box-sizing: border-box;
  border: 1px solid #cfe1f2;
  border-radius: 11px;
  background: #fff;
  color: #17395e;
  font: inherit;
  padding: 9px 11px;
}

.lesson-question-list__items {
  display: grid;
  gap: 10px;
}

.lesson-question-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 14px;
  padding: 17px;
  border: 1px solid #d5e6f5;
  border-radius: 16px;
  background: #fff;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.lesson-question-row:hover {
  border-color: #a9ccea;
  box-shadow: 0 8px 22px rgba(37, 90, 140, 0.08);
}

.lesson-question-row.is-pending {
  opacity: 0.62;
}

.lesson-question-row__order {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border-radius: 11px;
  background: #eaf3ff;
  color: #1f67af;
  font-weight: 800;
}

.lesson-question-row__title-line {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.lesson-question-row h3 {
  margin: 2px 0 0;
  font-size: 1rem;
  line-height: 1.4;
}

.lesson-question-row__warning {
  flex: 0 0 auto;
  padding: 4px 8px;
  border-radius: 999px;
  background: #fff2df;
  color: #985f12;
  font-size: 0.72rem;
  font-weight: 800;
}

.lesson-question-row__chinese {
  margin: 7px 0 0;
  color: #435f79;
}

.lesson-question-row__chinese span {
  color: #6f8192;
}

.lesson-question-row__badges,
.lesson-question-row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.lesson-question-row__badges {
  margin-top: 10px;
}

.lesson-question-row__badges > span {
  padding: 5px 9px;
  border-radius: 999px;
  background: #eef4fa;
  color: #3f5f7c;
  font-size: 0.75rem;
  font-weight: 700;
}

.lesson-question-row__badges .lesson-question-row__badge--usage {
  background: #e8f6ef;
  color: #28704e;
}

.lesson-question-row__meta {
  margin-top: 10px;
  color: #718294;
  font-size: 0.79rem;
}

.lesson-question-row__meta span:not(:last-child)::after {
  content: '•';
  margin-left: 7px;
  color: #a0afbd;
}

.lesson-question-row__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 7px;
}

.lesson-question-row__actions button {
  min-height: 34px;
  border: 1px solid #c8dff2;
  border-radius: 9px;
  background: #fff;
  color: #1d62a4;
  font-weight: 700;
  padding: 7px 10px;
  cursor: pointer;
}

.lesson-question-row__actions button.is-danger {
  color: #a13a34;
}

.lesson-question-row__actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.lesson-question-list__empty,
.lesson-question-list__state {
  padding: 34px 20px;
  border: 1px dashed #bfd7eb;
  border-radius: 16px;
  background: #f9fcff;
  text-align: center;
  color: #667b90;
}

.lesson-question-list__empty strong {
  color: #244b70;
}

.lesson-question-list__empty p {
  margin: 7px 0 15px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 1100px) {
  .lesson-question-list__filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lesson-question-list__search {
    grid-column: 1 / -1;
  }

  .lesson-question-row {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .lesson-question-row__actions {
    grid-column: 2;
    justify-content: flex-start;
  }
}

@media (max-width: 680px) {
  .lesson-question-list__header {
    align-items: stretch;
    flex-direction: column;
  }

  .lesson-question-list__filters {
    grid-template-columns: 1fr;
  }

  .lesson-question-list__search {
    grid-column: auto;
  }

  .lesson-question-row {
    grid-template-columns: 1fr;
  }

  .lesson-question-row__order {
    width: auto;
    height: auto;
    justify-self: start;
    padding: 5px 9px;
  }

  .lesson-question-row__actions {
    grid-column: 1;
  }
}
</style>
