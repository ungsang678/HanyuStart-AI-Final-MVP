<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'

import ImagePicker from '../../image/ImagePicker.vue'
import AppButton from '../../ui/AppButton.vue'
import {
  QUESTION_SKILL_TYPE_OPTIONS,
  QUESTION_TYPES,
  QUESTION_TYPE_OPTIONS,
  QUESTION_USAGE,
  QUESTION_USAGE_OPTIONS,
} from '../../../constants/learning'

const props = defineProps({
  open: {
    type: Boolean,
    default: false,
  },
  question: {
    type: Object,
    default: null,
  },
  nextSortOrder: {
    type: Number,
    default: 1,
  },
  isSaving: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['close', 'submit'])

const titleRef = ref(null)
const panelRef = ref(null)
const typeSelectRef = ref(null)
let returnFocusElement = null
const validationErrors = ref([])
const initialSnapshot = ref('')

const form = reactive({
  type: QUESTION_TYPES.MULTIPLE_CHOICE,
  skillType: 'vocabulary',
  usage: [QUESTION_USAGE.PRACTICE],
  promptVi: '',
  promptHanzi: '',
  promptPinyin: '',
  options: ['', '', '', ''],
  tokens: ['', ''],
  correctAnswer: '',
  explanationVi: '',
  imageSource: null,
  sortOrder: 1,
})

const isEditing = computed(() => Boolean(props.question?.id))
const isChoiceType = computed(() => [
  QUESTION_TYPES.MULTIPLE_CHOICE,
  QUESTION_TYPES.LISTENING_CHOICE,
].includes(form.type))
const isFillBlank = computed(() => form.type === QUESTION_TYPES.FILL_BLANK)
const isSentenceOrder = computed(() => form.type === QUESTION_TYPES.SENTENCE_ORDER)
const isListeningChoice = computed(() => form.type === QUESTION_TYPES.LISTENING_CHOICE)

const drawerTitle = computed(() => (
  isEditing.value ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi'
))

function cleanText(value) {
  return String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ')
}

function comparableText(value) {
  return cleanText(value).toLocaleLowerCase('vi')
}

function normalizedStringArray(value) {
  return Array.isArray(value)
    ? value.map(cleanText).filter(Boolean)
    : []
}

function serializeForm() {
  return JSON.stringify({
    type: form.type,
    skillType: form.skillType,
    usage: [...form.usage].sort(),
    promptVi: form.promptVi,
    promptHanzi: form.promptHanzi,
    promptPinyin: form.promptPinyin,
    options: [...form.options],
    tokens: [...form.tokens],
    correctAnswer: form.correctAnswer,
    explanationVi: form.explanationVi,
    imageSource: form.imageSource,
    sortOrder: Number(form.sortOrder || 0),
  })
}

const isDirty = computed(() => (
  props.open && serializeForm() !== initialSnapshot.value
))

function resetForm(question = null) {
  const type = question?.type || QUESTION_TYPES.MULTIPLE_CHOICE
  const sourceOptions = normalizedStringArray(question?.options)
  const sourceAnswer = question?.correctAnswer

  Object.assign(form, {
    type,
    skillType: question?.skillType || 'vocabulary',
    usage: Array.isArray(question?.usage) && question.usage.length
      ? [...question.usage]
      : [QUESTION_USAGE.PRACTICE],
    promptVi: question?.promptVi || '',
    promptHanzi: question?.promptHanzi || '',
    promptPinyin: question?.promptPinyin || '',
    options: sourceOptions.length
      ? [...sourceOptions]
      : ['', '', '', ''],
    tokens: type === QUESTION_TYPES.SENTENCE_ORDER
      ? (
        Array.isArray(sourceAnswer) && sourceAnswer.length
          ? [...sourceAnswer]
          : sourceOptions.length
            ? [...sourceOptions]
            : ['', '']
      )
      : ['', ''],
    correctAnswer: Array.isArray(sourceAnswer)
      ? ''
      : sourceAnswer || '',
    explanationVi: question?.explanationVi || '',
    imageSource: question?.imageSource || null,
    sortOrder: Number(question?.sortOrder || props.nextSortOrder || 1),
  })

  validationErrors.value = []
  nextTick(() => {
    initialSnapshot.value = serializeForm()
    typeSelectRef.value?.focus() || titleRef.value?.focus()
  })
}

function onTypeChanged() {
  validationErrors.value = []

  if (isChoiceType.value) {
    if (form.options.length < 2) form.options = ['', '', '', '']
    if (Array.isArray(form.correctAnswer)) form.correctAnswer = ''
  }

  if (isFillBlank.value && Array.isArray(form.correctAnswer)) {
    form.correctAnswer = ''
  }

  if (isSentenceOrder.value) {
    const currentOptions = normalizedStringArray(form.options)
    if (currentOptions.length >= 2) form.tokens = [...currentOptions]
    if (form.tokens.length < 2) form.tokens = ['', '']
  }

  if (isListeningChoice.value && form.skillType === 'vocabulary') {
    form.skillType = 'listening'
  }
}

function updateOption(index, value) {
  const previousValue = form.options[index]
  form.options[index] = value

  if (comparableText(form.correctAnswer) === comparableText(previousValue)) {
    form.correctAnswer = value
  }
}

function addOption() {
  form.options.push('')
}

function removeOption(index) {
  const removedValue = form.options[index]
  form.options.splice(index, 1)

  if (comparableText(form.correctAnswer) === comparableText(removedValue)) {
    form.correctAnswer = ''
  }
}

function addToken() {
  form.tokens.push('')
}

function removeToken(index) {
  form.tokens.splice(index, 1)
}

function moveToken(index, direction) {
  const destination = index + direction
  if (destination < 0 || destination >= form.tokens.length) return

  const nextTokens = [...form.tokens]
  const [token] = nextTokens.splice(index, 1)
  nextTokens.splice(destination, 0, token)
  form.tokens = nextTokens
}

function validateForm() {
  const errors = []
  const usage = form.usage.filter((value) => Object.values(QUESTION_USAGE).includes(value))

  if (!cleanText(form.promptVi)) {
    errors.push('Câu hỏi tiếng Việt không được để trống.')
  }

  if (usage.length === 0) {
    errors.push('Hãy chọn ít nhất một phạm vi sử dụng.')
  }

  if (isChoiceType.value) {
    const options = normalizedStringArray(form.options)
    const normalizedOptions = options.map(comparableText)

    if (options.length < 2) {
      errors.push('Câu hỏi lựa chọn cần ít nhất hai đáp án.')
    }

    if (new Set(normalizedOptions).size !== normalizedOptions.length) {
      errors.push('Các lựa chọn không được trùng nhau.')
    }

    if (!cleanText(form.correctAnswer)) {
      errors.push('Hãy chọn đáp án đúng bằng nút tròn bên cạnh lựa chọn.')
    } else if (!normalizedOptions.includes(comparableText(form.correctAnswer))) {
      errors.push('Đáp án đúng phải nằm trong danh sách lựa chọn.')
    }
  }

  if (isListeningChoice.value && !cleanText(form.promptHanzi)) {
    errors.push('Câu hỏi nghe cần có nội dung chữ Hán để phát âm.')
  }

  if (isFillBlank.value && !cleanText(form.correctAnswer)) {
    errors.push('Đáp án điền vào chỗ trống không được để trống.')
  }

  if (isSentenceOrder.value) {
    const tokens = normalizedStringArray(form.tokens)
    if (tokens.length < 2) {
      errors.push('Câu sắp xếp cần ít nhất hai thành phần.')
    }
  }

  if (!cleanText(form.explanationVi)) {
    errors.push('Giải thích đáp án không được để trống.')
  }

  if (!Number.isInteger(Number(form.sortOrder)) || Number(form.sortOrder) <= 0) {
    errors.push('Thứ tự mặc định phải là số nguyên lớn hơn không.')
  }

  validationErrors.value = errors
  return errors.length === 0
}

function buildPayload() {
  const options = isChoiceType.value
    ? normalizedStringArray(form.options)
    : isSentenceOrder.value
      ? normalizedStringArray(form.tokens)
      : []

  const correctAnswer = isSentenceOrder.value
    ? [...options]
    : cleanText(form.correctAnswer)

  return {
    type: form.type,
    skillType: form.skillType,
    usage: [...new Set(form.usage)],
    promptVi: cleanText(form.promptVi),
    promptHanzi: cleanText(form.promptHanzi),
    promptPinyin: cleanText(form.promptPinyin),
    options,
    correctAnswer,
    explanationVi: cleanText(form.explanationVi),
    imageSource: form.imageSource,
    sortOrder: Number(form.sortOrder),
  }
}

function submit() {
  if (!validateForm()) return
  emit('submit', buildPayload())
}

function requestClose({ force = false } = {}) {
  if (props.isSaving) return

  if (
    !force
    && isDirty.value
    && !window.confirm('Bạn có thay đổi chưa lưu. Bạn vẫn muốn đóng biểu mẫu?')
  ) {
    return
  }

  emit('close')
}

function previewPronunciation() {
  const text = cleanText(form.promptHanzi)
  if (!text || !('speechSynthesis' in window)) return

  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'zh-CN'

  const voices = window.speechSynthesis.getVoices()
  const chineseVoice = voices.find((voice) => /^zh(-|_)/i.test(voice.lang))
  if (chineseVoice) utterance.voice = chineseVoice

  window.speechSynthesis.speak(utterance)
}

function handleKeydown(event) {
  if (!props.open) return

  if (event.key === 'Escape') {
    requestClose()
    return
  }

  if (event.key !== 'Tab' || !panelRef.value) return

  const focusableElements = [...panelRef.value.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [href], [tabindex]:not([tabindex="-1"])',
  )].filter((element) => !element.hasAttribute('hidden'))

  if (!focusableElements.length) return

  const firstElement = focusableElements[0]
  const lastElement = focusableElements[focusableElements.length - 1]

  if (event.shiftKey && document.activeElement === firstElement) {
    event.preventDefault()
    lastElement.focus()
  } else if (!event.shiftKey && document.activeElement === lastElement) {
    event.preventDefault()
    firstElement.focus()
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      returnFocusElement = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
      resetForm(props.question)
      document.body.classList.add('lesson-drawer-open')
      window.addEventListener('keydown', handleKeydown)
    } else {
      document.body.classList.remove('lesson-drawer-open')
      window.removeEventListener('keydown', handleKeydown)
      nextTick(() => returnFocusElement?.focus?.())
    }
  },
)

watch(
  () => props.question?.id,
  () => {
    if (props.open) resetForm(props.question)
  },
)

onBeforeUnmount(() => {
  document.body.classList.remove('lesson-drawer-open')
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="lesson-drawer">
      <div v-if="open" class="lesson-question-drawer" role="presentation">
        <button
          class="lesson-question-drawer__backdrop"
          type="button"
          aria-label="Đóng biểu mẫu câu hỏi"
          @click="requestClose()"
        ></button>

        <aside
          ref="panelRef"
          class="lesson-question-drawer__panel"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="'lesson-question-drawer-title'"
        >
          <header class="lesson-question-drawer__header">
            <div>
              <p class="lesson-question-drawer__eyebrow">CÂU HỎI BÀI HỌC</p>
              <h2 id="lesson-question-drawer-title" ref="titleRef" tabindex="-1">
                {{ drawerTitle }}
              </h2>
              <p>Dữ liệu được lưu trực tiếp vào bài học và giữ nguyên contract Firestore hiện tại.</p>
            </div>

            <button
              class="lesson-question-drawer__close"
              type="button"
              aria-label="Đóng"
              :disabled="isSaving"
              @click="requestClose()"
            >
              ×
            </button>
          </header>

          <div class="lesson-question-drawer__body">
            <section class="lesson-question-section">
              <div class="lesson-question-section__title">
                <span>1</span>
                <div>
                  <h3>Thiết lập câu hỏi</h3>
                  <p>Chọn loại câu hỏi, kỹ năng và nơi câu hỏi được sử dụng.</p>
                </div>
              </div>

              <div class="lesson-question-grid lesson-question-grid--two">
                <label class="lesson-question-field">
                  <span>Loại câu hỏi</span>
                  <select ref="typeSelectRef" v-model="form.type" @change="onTypeChanged">
                    <option
                      v-for="option in QUESTION_TYPE_OPTIONS"
                      :key="option.value"
                      :value="option.value"
                    >
                      {{ option.label }}
                    </option>
                  </select>
                </label>

                <label class="lesson-question-field">
                  <span>Kỹ năng</span>
                  <select v-model="form.skillType">
                    <option
                      v-for="option in QUESTION_SKILL_TYPE_OPTIONS"
                      :key="option.value"
                      :value="option.value"
                    >
                      {{ option.label }}
                    </option>
                  </select>
                </label>
              </div>

              <fieldset class="lesson-question-usage">
                <legend>Sử dụng câu hỏi cho</legend>
                <label
                  v-for="option in QUESTION_USAGE_OPTIONS"
                  :key="option.value"
                  class="lesson-question-usage__option"
                >
                  <input v-model="form.usage" type="checkbox" :value="option.value" />
                  <span>
                    <strong>{{ option.label }}</strong>
                    <small>
                      {{ option.value === QUESTION_USAGE.PRACTICE
                        ? 'Xuất hiện trong phiên luyện tập của người học.'
                        : 'Được dùng trong bài kiểm tra tính điểm.' }}
                    </small>
                  </span>
                </label>
              </fieldset>
            </section>

            <section class="lesson-question-section">
              <div class="lesson-question-section__title">
                <span>2</span>
                <div>
                  <h3>Nội dung câu hỏi</h3>
                  <p>Nhập câu hỏi hiển thị và phần tiếng Trung liên quan.</p>
                </div>
              </div>

              <label class="lesson-question-field">
                <span>Câu hỏi tiếng Việt <b>*</b></span>
                <textarea
                  v-model="form.promptVi"
                  rows="3"
                  placeholder="Ví dụ: “你好” nghĩa là gì?"
                ></textarea>
              </label>

              <div class="lesson-question-grid lesson-question-grid--two">
                <label class="lesson-question-field">
                  <span>Chữ Hán {{ isListeningChoice ? '*' : '' }}</span>
                  <input v-model="form.promptHanzi" type="text" placeholder="Ví dụ: 你好" />
                </label>

                <label class="lesson-question-field">
                  <span>Pinyin</span>
                  <input v-model="form.promptPinyin" type="text" placeholder="Ví dụ: nǐ hǎo" />
                </label>
              </div>

              <button
                v-if="isListeningChoice"
                class="lesson-question-listen-button"
                type="button"
                :disabled="!form.promptHanzi"
                @click="previewPronunciation"
              >
                Nghe thử nội dung
              </button>
            </section>

            <section class="lesson-question-section">
              <div class="lesson-question-section__title">
                <span>3</span>
                <div>
                  <h3>Đáp án</h3>
                  <p v-if="isChoiceType">Chọn đáp án đúng bằng nút tròn bên cạnh từng lựa chọn.</p>
                  <p v-else-if="isFillBlank">Nhập đáp án chính xác mà người học cần điền.</p>
                  <p v-else>Nhập các thành phần theo đúng thứ tự của câu hoàn chỉnh.</p>
                </div>
              </div>

              <div v-if="isChoiceType" class="lesson-question-options">
                <div
                  v-for="(option, index) in form.options"
                  :key="`option-${index}`"
                  class="lesson-question-option-row"
                >
                  <label class="lesson-question-option-row__radio" :title="`Chọn đáp án ${index + 1} là đáp án đúng`">
                    <input
                      v-model="form.correctAnswer"
                      type="radio"
                      :value="option"
                      :disabled="!cleanText(option)"
                    />
                    <span>{{ String.fromCharCode(65 + index) }}</span>
                  </label>

                  <input
                    :value="option"
                    type="text"
                    :placeholder="`Lựa chọn ${index + 1}`"
                    @input="updateOption(index, $event.target.value)"
                  />

                  <button
                    type="button"
                    aria-label="Xóa lựa chọn"
                    :disabled="form.options.length <= 2"
                    @click="removeOption(index)"
                  >
                    Xóa
                  </button>
                </div>

                <button class="lesson-question-add-row" type="button" @click="addOption">
                  + Thêm lựa chọn
                </button>
              </div>

              <label v-else-if="isFillBlank" class="lesson-question-field">
                <span>Đáp án đúng <b>*</b></span>
                <input
                  v-model="form.correctAnswer"
                  type="text"
                  placeholder="Ví dụ: 叫"
                />
                <small>Phiên bản hiện tại lưu một đáp án chuẩn để tương thích evaluator.</small>
              </label>

              <div v-else class="lesson-question-tokens">
                <div
                  v-for="(token, index) in form.tokens"
                  :key="`token-${index}`"
                  class="lesson-question-token-row"
                >
                  <span class="lesson-question-token-row__index">{{ index + 1 }}</span>
                  <input v-model="form.tokens[index]" type="text" :placeholder="`Thành phần ${index + 1}`" />
                  <button type="button" :disabled="index === 0" @click="moveToken(index, -1)">Lên</button>
                  <button type="button" :disabled="index === form.tokens.length - 1" @click="moveToken(index, 1)">Xuống</button>
                  <button type="button" :disabled="form.tokens.length <= 2" @click="removeToken(index)">Xóa</button>
                </div>

                <button class="lesson-question-add-row" type="button" @click="addToken">
                  + Thêm thành phần
                </button>

                <p class="lesson-question-helper">
                  Hệ thống lưu thứ tự trên làm đáp án chuẩn. Phiên luyện tập có thể xáo trộn cách hiển thị ở runtime.
                </p>
              </div>
            </section>

            <section class="lesson-question-section">
              <div class="lesson-question-section__title">
                <span>4</span>
                <div>
                  <h3>Giải thích</h3>
                  <p>Giải thích ngắn gọn vì sao đáp án đúng để hỗ trợ người học sau khi trả lời.</p>
                </div>
              </div>

              <label class="lesson-question-field">
                <span>Giải thích đáp án <b>*</b></span>
                <textarea
                  v-model="form.explanationVi"
                  rows="4"
                  placeholder="Ví dụ: 你好 là cách chào hỏi phổ biến trong tiếng Trung."
                ></textarea>
              </label>
            </section>

            <details class="lesson-question-advanced">
              <summary>Hình ảnh và thiết lập nâng cao</summary>

              <div class="lesson-question-advanced__content">
                <div class="lesson-question-field">
                  <span>Hình minh họa</span>
                  <ImagePicker v-model="form.imageSource" variant="card" />
                </div>

                <label class="lesson-question-field">
                  <span>Thứ tự mặc định</span>
                  <input v-model.number="form.sortOrder" type="number" min="1" step="1" />
                  <small>Khi thêm mới, hệ thống tự đề xuất vị trí tiếp theo.</small>
                </label>
              </div>
            </details>

            <div v-if="validationErrors.length" class="lesson-question-errors" role="alert">
              <strong>Chưa thể lưu câu hỏi</strong>
              <ul>
                <li v-for="error in validationErrors" :key="error">{{ error }}</li>
              </ul>
            </div>
          </div>

          <footer class="lesson-question-drawer__footer">
            <p>{{ isDirty ? 'Có thay đổi chưa lưu' : 'Chưa có thay đổi mới' }}</p>
            <div>
              <AppButton type="button" variant="secondary" :disabled="isSaving" @click="requestClose()">
                Hủy
              </AppButton>
              <AppButton type="button" :disabled="isSaving" @click="submit">
                {{ isSaving ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Thêm câu hỏi' }}
              </AppButton>
            </div>
          </footer>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.lesson-question-drawer {
  position: fixed;
  inset: 0;
  z-index: 1600;
  display: flex;
  justify-content: flex-end;
}

.lesson-question-drawer__backdrop {
  position: absolute;
  inset: 0;
  width: 100%;
  border: 0;
  background: rgba(15, 39, 67, 0.46);
  cursor: default;
}

.lesson-question-drawer__panel {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(760px, 94vw);
  height: 100%;
  background: #fffdf9;
  box-shadow: -18px 0 48px rgba(20, 56, 91, 0.18);
  color: #17395e;
}

.lesson-question-drawer__header,
.lesson-question-drawer__footer {
  padding: 22px 26px;
  border-color: #d9e8f7;
  background: rgba(255, 253, 249, 0.98);
}

.lesson-question-drawer__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  border-bottom: 1px solid #d9e8f7;
}

.lesson-question-drawer__header h2 {
  margin: 2px 0 6px;
  font-size: clamp(1.4rem, 2.2vw, 1.9rem);
  outline: none;
}

.lesson-question-drawer__header p {
  margin: 0;
  color: #63768a;
  line-height: 1.5;
}

.lesson-question-drawer__eyebrow {
  color: #2768b5 !important;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
}

.lesson-question-drawer__close {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  border: 1px solid #cfe1f3;
  border-radius: 999px;
  background: #ffffff;
  color: #17395e;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
}

.lesson-question-drawer__body {
  min-height: 0;
  overflow-y: auto;
  padding: 24px 26px 36px;
}

.lesson-question-section {
  padding: 22px;
  border: 1px solid #d9e8f7;
  border-radius: 18px;
  background: #ffffff;
}

.lesson-question-section + .lesson-question-section,
.lesson-question-advanced,
.lesson-question-errors {
  margin-top: 18px;
}

.lesson-question-section__title {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 18px;
}

.lesson-question-section__title > span {
  display: grid;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  place-items: center;
  border-radius: 999px;
  background: #e8f2ff;
  color: #1d65b3;
  font-weight: 800;
}

.lesson-question-section__title h3 {
  margin: 2px 0 4px;
  font-size: 1rem;
}

.lesson-question-section__title p {
  margin: 0;
  color: #6a7b8e;
  font-size: 0.88rem;
  line-height: 1.45;
}

.lesson-question-grid {
  display: grid;
  gap: 14px;
}

.lesson-question-grid--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.lesson-question-field {
  display: grid;
  gap: 7px;
  min-width: 0;
}

.lesson-question-field + .lesson-question-field {
  margin-top: 14px;
}

.lesson-question-grid .lesson-question-field + .lesson-question-field {
  margin-top: 0;
}

.lesson-question-field > span,
.lesson-question-usage legend {
  color: #415b75;
  font-size: 0.83rem;
  font-weight: 800;
}

.lesson-question-field b {
  color: #c33b35;
}

.lesson-question-field input,
.lesson-question-field select,
.lesson-question-field textarea,
.lesson-question-option-row > input,
.lesson-question-token-row > input {
  width: 100%;
  min-height: 44px;
  box-sizing: border-box;
  border: 1px solid #c9dff2;
  border-radius: 12px;
  background: #fff;
  color: #17395e;
  font: inherit;
  padding: 10px 12px;
}

.lesson-question-field textarea {
  resize: vertical;
  min-height: 92px;
}

.lesson-question-field input:focus,
.lesson-question-field select:focus,
.lesson-question-field textarea:focus,
.lesson-question-option-row > input:focus,
.lesson-question-token-row > input:focus {
  border-color: #2c72bd;
  outline: 3px solid rgba(44, 114, 189, 0.16);
}

.lesson-question-field small,
.lesson-question-helper {
  color: #6a7b8e;
  font-size: 0.78rem;
  line-height: 1.45;
}

.lesson-question-usage {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 18px 0 0;
  padding: 0;
  border: 0;
}

.lesson-question-usage legend {
  grid-column: 1 / -1;
  margin-bottom: 2px;
}

.lesson-question-usage__option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 13px;
  border: 1px solid #d4e5f5;
  border-radius: 13px;
  background: #f8fbff;
  cursor: pointer;
}

.lesson-question-usage__option:has(input:checked) {
  border-color: #2b71bc;
  background: #eaf3ff;
}

.lesson-question-usage__option input {
  width: 18px;
  height: 18px;
  margin: 2px 0 0;
  accent-color: #176cc4;
}

.lesson-question-usage__option span {
  display: grid;
  gap: 3px;
}

.lesson-question-usage__option small {
  color: #6b7c8e;
  line-height: 1.35;
}

.lesson-question-options,
.lesson-question-tokens {
  display: grid;
  gap: 10px;
}

.lesson-question-option-row,
.lesson-question-token-row {
  display: grid;
  align-items: center;
  gap: 9px;
}

.lesson-question-option-row {
  grid-template-columns: auto minmax(0, 1fr) auto;
}

.lesson-question-token-row {
  grid-template-columns: auto minmax(0, 1fr) auto auto auto;
}

.lesson-question-option-row__radio {
  display: grid;
  position: relative;
  place-items: center;
  cursor: pointer;
}

.lesson-question-option-row__radio input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.lesson-question-option-row__radio span,
.lesson-question-token-row__index {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 1px solid #bed7ef;
  border-radius: 10px;
  background: #f5f9ff;
  color: #285c91;
  font-weight: 800;
}

.lesson-question-option-row__radio:has(input:checked) span {
  border-color: #176cc4;
  background: #176cc4;
  color: #fff;
}

.lesson-question-option-row button,
.lesson-question-token-row button,
.lesson-question-add-row,
.lesson-question-listen-button {
  min-height: 38px;
  border: 1px solid #c9dff2;
  border-radius: 10px;
  background: #fff;
  color: #1d5f9f;
  font-weight: 700;
  padding: 8px 11px;
  cursor: pointer;
}

.lesson-question-add-row {
  justify-self: start;
  margin-top: 2px;
}

.lesson-question-listen-button {
  margin-top: 14px;
}

.lesson-question-option-row button:disabled,
.lesson-question-token-row button:disabled,
.lesson-question-listen-button:disabled {
  opacity: 0.46;
  cursor: not-allowed;
}

.lesson-question-advanced {
  border: 1px solid #d9e8f7;
  border-radius: 16px;
  background: #fff;
}

.lesson-question-advanced summary {
  padding: 16px 18px;
  cursor: pointer;
  font-weight: 800;
}

.lesson-question-advanced__content {
  display: grid;
  gap: 18px;
  padding: 0 18px 18px;
}

.lesson-question-errors {
  padding: 15px 17px;
  border: 1px solid #f2b7b3;
  border-radius: 14px;
  background: #fff3f2;
  color: #8d2924;
}

.lesson-question-errors ul {
  margin: 8px 0 0;
  padding-left: 20px;
}

.lesson-question-drawer__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  border-top: 1px solid #d9e8f7;
}

.lesson-question-drawer__footer p {
  margin: 0;
  color: #6a7b8e;
  font-size: 0.82rem;
}

.lesson-question-drawer__footer > div {
  display: flex;
  gap: 10px;
}

.lesson-drawer-enter-active,
.lesson-drawer-leave-active {
  transition: opacity 0.2s ease;
}

.lesson-drawer-enter-active .lesson-question-drawer__panel,
.lesson-drawer-leave-active .lesson-question-drawer__panel {
  transition: transform 0.24s ease;
}

.lesson-drawer-enter-from,
.lesson-drawer-leave-to {
  opacity: 0;
}

.lesson-drawer-enter-from .lesson-question-drawer__panel,
.lesson-drawer-leave-to .lesson-question-drawer__panel {
  transform: translateX(28px);
}

@media (max-width: 720px) {
  .lesson-question-drawer__panel {
    width: 100%;
  }

  .lesson-question-drawer__header,
  .lesson-question-drawer__body,
  .lesson-question-drawer__footer {
    padding-left: 18px;
    padding-right: 18px;
  }

  .lesson-question-grid--two,
  .lesson-question-usage {
    grid-template-columns: 1fr;
  }

  .lesson-question-token-row {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .lesson-question-token-row button:nth-of-type(1),
  .lesson-question-token-row button:nth-of-type(2) {
    display: none;
  }

  .lesson-question-drawer__footer {
    align-items: stretch;
    flex-direction: column;
  }

  .lesson-question-drawer__footer > div {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
}
</style>

<style>
body.lesson-drawer-open {
  overflow: hidden;
}
</style>
