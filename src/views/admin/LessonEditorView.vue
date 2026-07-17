<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'

import LessonEditorHeader from '../../components/admin/lesson-editor/LessonEditorHeader.vue'
import LessonQuestionDrawer from '../../components/admin/lesson-editor/LessonQuestionDrawer.vue'
import LessonQuestionList from '../../components/admin/lesson-editor/LessonQuestionList.vue'
import ImagePicker from '../../components/image/ImagePicker.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppModal from '../../components/ui/AppModal.vue'
import { LEARNING_LEVELS, LEARNING_STATUSES } from '../../constants/learning'
import { useToast } from '../../composables/useToast'
import { useAdminCmsStore } from '../../stores/admin-cms.store'

const TAB_KEYS = {
  BASIC: 'basic',
  VOCABULARY: 'vocabulary',
  PATTERNS: 'patterns',
  DIALOGUES: 'dialogues',
  QUESTIONS: 'questions',
  IMAGES: 'images',
  PREVIEW: 'preview',
}

const tabs = [
  { key: TAB_KEYS.BASIC, label: 'Thông tin cơ bản' },
  { key: TAB_KEYS.VOCABULARY, label: 'Từ vựng' },
  { key: TAB_KEYS.PATTERNS, label: 'Mẫu câu' },
  { key: TAB_KEYS.DIALOGUES, label: 'Hội thoại' },
  { key: TAB_KEYS.QUESTIONS, label: 'Câu hỏi luyện tập & Quiz' },
  { key: TAB_KEYS.IMAGES, label: 'Hình ảnh' },
  { key: TAB_KEYS.PREVIEW, label: 'Xem trước' },
]

const route = useRoute()
const router = useRouter()
const toast = useToast()
const adminCmsStore = useAdminCmsStore()

const activeTab = ref(TAB_KEYS.BASIC)
const notice = ref('')
const itemModalOpen = ref(false)
const editingItem = ref(null)
const pendingDelete = ref(null)
const itemNotice = ref('')
const questionDrawerOpen = ref(false)
const editingQuestion = ref(null)
const lessonBaseline = ref('')

const isNew = computed(() => route.path.endsWith('/new'))
const lessonId = computed(() => (isNew.value ? '' : String(route.params.lessonId || '')))
const currentLessonId = computed(() => adminCmsStore.currentLesson?.id || lessonId.value)
const hasPersistedLesson = computed(() => Boolean(currentLessonId.value))
const activeTabConfig = computed(() => tabs.find((tab) => tab.key === activeTab.value) || tabs[0])

const lessonForm = reactive({
  topicId: '',
  titleVi: '',
  titleHanzi: '',
  pinyin: '',
  descriptionVi: '',
  summaryVi: '',
  level: LEARNING_LEVELS.BEGINNER,
  status: LEARNING_STATUSES.DRAFT,
  sortOrder: 0,
  estimatedMinutes: 10,
  tags: '',
  objectives: '',
  coverImageSource: null,
})

const itemDraft = reactive({
  hanzi: '',
  pinyin: '',
  meaningVi: '',
  wordType: 'word',
  exampleHanzi: '',
  examplePinyin: '',
  exampleMeaningVi: '',
  patternHanzi: '',
  patternPinyin: '',
  explanationVi: '',
  speaker: 'A',
  speakerLabelVi: '',
  lineHanzi: '',
  linePinyin: '',
  lineMeaningVi: '',
  imageSource: null,
  sortOrder: 0,
})

const contentItems = computed(() => {
  if (activeTab.value === TAB_KEYS.VOCABULARY) return adminCmsStore.currentLessonContent.vocabularies
  if (activeTab.value === TAB_KEYS.PATTERNS) return adminCmsStore.currentLessonContent.sentencePatterns
  if (activeTab.value === TAB_KEYS.DIALOGUES) return adminCmsStore.currentLessonContent.dialogues
  return []
})

const nextQuestionSortOrder = computed(() => (
  adminCmsStore.currentLessonContent.practiceQuestions.reduce(
    (maximum, question) => Math.max(maximum, Number(question.sortOrder || 0)),
    0,
  ) + 1
))

const modalTitle = computed(() => {
  const action = editingItem.value ? 'Chỉnh sửa' : 'Thêm'
  const names = {
    [TAB_KEYS.VOCABULARY]: 'từ vựng',
    [TAB_KEYS.PATTERNS]: 'mẫu câu',
    [TAB_KEYS.DIALOGUES]: 'câu hội thoại',
  }
  return `${action} ${names[activeTab.value] || 'nội dung'}`
})

const tagsPreview = computed(() => String(lessonForm.tags || '')
  .split(',')
  .map((tag) => tag.trim())
  .filter(Boolean))

const objectivesPreview = computed(() => String(lessonForm.objectives || '')
  .split(/\r?\n/)
  .map((objective) => objective.trim())
  .filter(Boolean))

const contentSummary = computed(() => ({
  vocabularies: adminCmsStore.currentLessonContent.vocabularies.length,
  patterns: adminCmsStore.currentLessonContent.sentencePatterns.length,
  dialogues: adminCmsStore.currentLessonContent.dialogues.length,
  questions: adminCmsStore.currentLessonContent.practiceQuestions.length,
}))

const lessonStatusLabel = computed(() => ({
  [LEARNING_STATUSES.DRAFT]: 'Bản nháp',
  [LEARNING_STATUSES.PUBLISHED]: 'Đã xuất bản',
  [LEARNING_STATUSES.ARCHIVED]: 'Đã lưu trữ',
}[lessonForm.status] || lessonForm.status))

function serializeLessonForm() {
  return JSON.stringify({
    ...lessonForm,
    coverImageSource: lessonForm.coverImageSource || null,
  })
}

const hasUnsavedLessonChanges = computed(() => (
  Boolean(lessonBaseline.value) && serializeLessonForm() !== lessonBaseline.value
))

function hydrateLessonForm(lesson) {
  Object.assign(lessonForm, {
    topicId: lesson?.topicId || adminCmsStore.topics[0]?.id || '',
    titleVi: lesson?.titleVi || '',
    titleHanzi: lesson?.titleHanzi || '',
    pinyin: lesson?.pinyin || '',
    descriptionVi: lesson?.descriptionVi || '',
    summaryVi: lesson?.summaryVi || '',
    level: lesson?.level || LEARNING_LEVELS.BEGINNER,
    status: lesson?.contentStatus || lesson?.status || LEARNING_STATUSES.DRAFT,
    sortOrder: Number(lesson?.sortOrder || adminCmsStore.lessons.length + 1),
    estimatedMinutes: Number(lesson?.estimatedMinutes || 10),
    tags: Array.isArray(lesson?.tags) ? lesson.tags.join(', ') : '',
    objectives: Array.isArray(lesson?.objectives) ? lesson.objectives.join('\n') : '',
    coverImageSource: lesson?.coverImageSource || null,
  })
  lessonBaseline.value = serializeLessonForm()
}

async function loadPage() {
  notice.value = ''

  try {
    await Promise.all([
      adminCmsStore.fetchTopics({ includeArchived: true }),
      adminCmsStore.fetchLessons({ includeArchived: true }),
    ])

    if (isNew.value) {
      adminCmsStore.clearCurrentLesson()
      hydrateLessonForm(null)
    } else {
      await adminCmsStore.fetchLessonContent(lessonId.value)
      hydrateLessonForm(adminCmsStore.currentLesson)
    }
  } catch (error) {
    toast.error('Không tải được trình chỉnh sửa', error.message)
  }
}

async function saveLesson() {
  notice.value = ''

  try {
    const lesson = await adminCmsStore.saveLesson(currentLessonId.value, lessonForm)
    hydrateLessonForm(lesson)
    notice.value = 'Đã lưu thông tin bài học vào Firestore.'
    toast.success('Đã lưu bài học', lesson.titleVi)

    if (isNew.value) {
      await router.replace(`/admin/lessons/${lesson.id}/edit`)
    }
  } catch (error) {
    notice.value = error.message
    toast.error('Không lưu được bài học', error.message)
  }
}

function standardContentNextOrder() {
  return contentItems.value.reduce(
    (maximum, item) => Math.max(maximum, Number(item.sortOrder || 0)),
    0,
  ) + 1
}

function resetItemDraft() {
  Object.assign(itemDraft, {
    hanzi: '',
    pinyin: '',
    meaningVi: '',
    wordType: 'word',
    exampleHanzi: '',
    examplePinyin: '',
    exampleMeaningVi: '',
    patternHanzi: '',
    patternPinyin: '',
    explanationVi: '',
    speaker: 'A',
    speakerLabelVi: '',
    lineHanzi: '',
    linePinyin: '',
    lineMeaningVi: '',
    imageSource: null,
    sortOrder: standardContentNextOrder(),
  })
  itemNotice.value = ''
}

function ensurePersistedLesson() {
  if (hasPersistedLesson.value) return true

  toast.warning(
    'Hãy lưu thông tin bài học trước',
    'Cần tạo document bài học trước khi thêm nội dung con.',
  )
  activeTab.value = TAB_KEYS.BASIC
  return false
}

function openCreateItem() {
  if (!ensurePersistedLesson()) return

  editingItem.value = null
  resetItemDraft()
  itemModalOpen.value = true
}

function openCreateQuestion() {
  if (!ensurePersistedLesson()) return

  editingQuestion.value = null
  questionDrawerOpen.value = true
}

function examplesFromDraft() {
  if (!itemDraft.exampleHanzi && !itemDraft.examplePinyin && !itemDraft.exampleMeaningVi) return []
  return [{
    hanzi: itemDraft.exampleHanzi,
    pinyin: itemDraft.examplePinyin,
    meaningVi: itemDraft.exampleMeaningVi,
  }]
}

function openEditItem(item) {
  editingItem.value = item
  resetItemDraft()

  if (activeTab.value === TAB_KEYS.VOCABULARY) {
    Object.assign(itemDraft, {
      hanzi: item.hanzi,
      pinyin: item.pinyin,
      meaningVi: item.meaningVi,
      wordType: item.wordType || 'word',
      exampleHanzi: item.examples?.[0]?.hanzi || item.exampleHanzi || '',
      examplePinyin: item.examples?.[0]?.pinyin || item.examplePinyin || '',
      exampleMeaningVi: item.examples?.[0]?.meaningVi || item.exampleMeaningVi || '',
      imageSource: item.imageSource,
      sortOrder: item.sortOrder,
    })
  } else if (activeTab.value === TAB_KEYS.PATTERNS) {
    Object.assign(itemDraft, {
      patternHanzi: item.patternHanzi,
      patternPinyin: item.patternPinyin,
      meaningVi: item.meaningVi,
      explanationVi: item.explanationVi,
      exampleHanzi: item.examples?.[0]?.hanzi || '',
      examplePinyin: item.examples?.[0]?.pinyin || '',
      exampleMeaningVi: item.examples?.[0]?.meaningVi || '',
      sortOrder: item.sortOrder,
    })
  } else {
    Object.assign(itemDraft, {
      speaker: item.speaker,
      speakerLabelVi: item.speakerLabelVi,
      lineHanzi: item.lineHanzi,
      linePinyin: item.linePinyin,
      lineMeaningVi: item.lineMeaningVi,
      sortOrder: item.sortOrder,
    })
  }

  itemModalOpen.value = true
}

function openEditQuestion(question) {
  editingQuestion.value = question
  questionDrawerOpen.value = true
}

function closeQuestionDrawer() {
  questionDrawerOpen.value = false
  editingQuestion.value = null
}

function duplicateQuestion(question) {
  editingQuestion.value = {
    ...question,
    id: '',
    promptVi: `${question.promptVi || 'Câu hỏi'} (bản sao)`,
    usage: [...(question.usage || [])],
    options: [...(question.options || [])],
    correctAnswer: Array.isArray(question.correctAnswer)
      ? [...question.correctAnswer]
      : question.correctAnswer,
    sortOrder: nextQuestionSortOrder.value,
  }
  questionDrawerOpen.value = true
}

function payloadForActiveTab() {
  if (activeTab.value === TAB_KEYS.VOCABULARY) {
    return {
      hanzi: itemDraft.hanzi,
      pinyin: itemDraft.pinyin,
      meaningVi: itemDraft.meaningVi,
      wordType: itemDraft.wordType,
      examples: examplesFromDraft(),
      imageSource: itemDraft.imageSource,
      sortOrder: itemDraft.sortOrder,
    }
  }

  if (activeTab.value === TAB_KEYS.PATTERNS) {
    return {
      patternHanzi: itemDraft.patternHanzi,
      patternPinyin: itemDraft.patternPinyin,
      meaningVi: itemDraft.meaningVi,
      explanationVi: itemDraft.explanationVi,
      examples: examplesFromDraft(),
      sortOrder: itemDraft.sortOrder,
    }
  }

  return {
    speaker: itemDraft.speaker,
    speakerLabelVi: itemDraft.speakerLabelVi,
    lineHanzi: itemDraft.lineHanzi,
    linePinyin: itemDraft.linePinyin,
    lineMeaningVi: itemDraft.lineMeaningVi,
    sortOrder: itemDraft.sortOrder,
  }
}

async function saveItem() {
  itemNotice.value = ''
  const id = editingItem.value?.id || ''

  try {
    if (activeTab.value === TAB_KEYS.VOCABULARY) {
      await adminCmsStore.saveVocabulary(currentLessonId.value, id, payloadForActiveTab())
    } else if (activeTab.value === TAB_KEYS.PATTERNS) {
      await adminCmsStore.saveSentencePattern(currentLessonId.value, id, payloadForActiveTab())
    } else {
      await adminCmsStore.saveDialogue(currentLessonId.value, id, payloadForActiveTab())
    }

    toast.success('Đã lưu nội dung', activeTabConfig.value.label)
    itemModalOpen.value = false
  } catch (error) {
    itemNotice.value = error.message
    toast.error('Không lưu được nội dung', error.message)
  }
}

async function saveQuestion(payload) {
  const id = editingQuestion.value?.id || ''

  try {
    await adminCmsStore.savePracticeQuestion(currentLessonId.value, id, payload)
    questionDrawerOpen.value = false
    editingQuestion.value = null
    toast.success(id ? 'Đã cập nhật câu hỏi' : 'Đã thêm câu hỏi', payload.promptVi)
  } catch (error) {
    toast.error('Không lưu được câu hỏi', error.message)
  }
}

function requestDeleteItem(item, tab = activeTab.value) {
  pendingDelete.value = { item, tab }
}

async function confirmDeleteItem() {
  if (!pendingDelete.value) return

  const { item, tab } = pendingDelete.value

  try {
    if (tab === TAB_KEYS.VOCABULARY) {
      await adminCmsStore.deleteVocabulary(currentLessonId.value, item.id)
    } else if (tab === TAB_KEYS.PATTERNS) {
      await adminCmsStore.deleteSentencePattern(currentLessonId.value, item.id)
    } else if (tab === TAB_KEYS.DIALOGUES) {
      await adminCmsStore.deleteDialogue(currentLessonId.value, item.id)
    } else {
      await adminCmsStore.deletePracticeQuestion(currentLessonId.value, item.id)
    }

    pendingDelete.value = null
    toast.success('Đã xóa nội dung')
  } catch (error) {
    toast.error('Không xóa được nội dung', error.message)
  }
}

async function validateForPublish() {
  if (!hasPersistedLesson.value) return

  try {
    const result = await adminCmsStore.validateCurrentLessonForPublish(currentLessonId.value)
    notice.value = result.valid
      ? 'Bài học đã đủ điều kiện xuất bản.'
      : result.errors.join(' ')
  } catch (error) {
    notice.value = error.message
  }
}

function contentTitle(item) {
  if (activeTab.value === TAB_KEYS.VOCABULARY) return `${item.hanzi} · ${item.pinyin}`
  if (activeTab.value === TAB_KEYS.PATTERNS) return item.patternHanzi
  return `${item.speakerLabelVi || item.speaker} · ${item.lineHanzi}`
}

function contentDescription(item) {
  if (activeTab.value === TAB_KEYS.VOCABULARY) return item.meaningVi
  if (activeTab.value === TAB_KEYS.PATTERNS) return item.meaningVi
  return item.lineMeaningVi
}

function deleteTitle() {
  if (!pendingDelete.value) return 'Xóa nội dung?'
  return pendingDelete.value.tab === TAB_KEYS.QUESTIONS
    ? 'Xóa câu hỏi này?'
    : 'Xóa nội dung này?'
}

function beforeUnload(event) {
  if (!hasUnsavedLessonChanges.value) return
  event.preventDefault()
  event.returnValue = ''
}

watch(lessonId, loadPage)

onMounted(() => {
  loadPage()
  window.addEventListener('beforeunload', beforeUnload)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
})

onBeforeRouteLeave(() => {
  if (!hasUnsavedLessonChanges.value) return true
  return window.confirm('Thông tin bài học có thay đổi chưa lưu. Bạn vẫn muốn rời trang?')
})
</script>

<template>
  <section class="admin-page lesson-editor-page">
    <LessonEditorHeader
      :title="isNew ? 'Tạo bài học mới' : `Chỉnh sửa bài học: ${lessonForm.titleVi || currentLessonId}`"
      description="Quản lý thông tin, nội dung học, câu hỏi, hình ảnh và kiểm tra trước khi xuất bản."
    >
      <template #actions>
        <span
          class="lesson-editor-save-status"
          :class="{ 'is-dirty': hasUnsavedLessonChanges }"
        >
          {{ hasUnsavedLessonChanges ? 'Có thay đổi chưa lưu' : 'Thông tin đã đồng bộ' }}
        </span>
        <AppButton
          v-if="hasPersistedLesson"
          :to="`/admin/lessons/${currentLessonId}/preview`"
          variant="secondary"
        >
          Xem như người học
        </AppButton>
      </template>
    </LessonEditorHeader>

    <nav class="lesson-editor-tabs" aria-label="Các phần của bài học">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        :class="{ 'is-active': activeTab === tab.key }"
        @click="activeTab = tab.key"
      >
        {{ tab.label }}
      </button>
    </nav>

    <p v-if="adminCmsStore.isLoading" class="admin-action-note" role="status">
      Đang tải dữ liệu bài học...
    </p>
    <p v-else-if="adminCmsStore.error" class="admin-action-note admin-action-note--error" role="alert">
      {{ adminCmsStore.error }}
    </p>

    <section v-else class="lesson-editor-card">
      <template v-if="activeTab === TAB_KEYS.BASIC">
        <header class="lesson-editor-section-header">
          <div>
            <h2>Thông tin cơ bản</h2>
            <p>Thiết lập tên bài học, nội dung giới thiệu và cấu hình hiển thị.</p>
          </div>
        </header>

        <div class="lesson-editor-form-sections">
          <section class="lesson-editor-form-section">
            <div class="lesson-editor-form-section__heading">
              <span>1</span>
              <div>
                <h3>Thông tin nhận diện</h3>
                <p>Thông tin chính được hiển thị trong danh sách và trang bài học.</p>
              </div>
            </div>

            <div class="lesson-editor-grid lesson-editor-grid--two">
              <label class="admin-field">
                <span>Chủ đề</span>
                <select v-model="lessonForm.topicId">
                  <option value="">Chọn chủ đề</option>
                  <option v-for="topic in adminCmsStore.topics" :key="topic.id" :value="topic.id">
                    {{ topic.titleVi }}
                  </option>
                </select>
              </label>

              <label class="admin-field">
                <span>Tiêu đề tiếng Việt</span>
                <input v-model="lessonForm.titleVi" type="text" placeholder="Ví dụ: Chào hỏi cơ bản" />
              </label>

              <label class="admin-field">
                <span>Tiêu đề chữ Hán</span>
                <input v-model="lessonForm.titleHanzi" type="text" placeholder="Ví dụ: 打招呼" />
              </label>

              <label class="admin-field">
                <span>Pinyin</span>
                <input v-model="lessonForm.pinyin" type="text" placeholder="Ví dụ: dǎ zhāohu" />
              </label>
            </div>
          </section>

          <section class="lesson-editor-form-section">
            <div class="lesson-editor-form-section__heading">
              <span>2</span>
              <div>
                <h3>Nội dung giới thiệu</h3>
                <p>Mô tả ngắn gọn giá trị học tập và mục tiêu của bài học.</p>
              </div>
            </div>

            <div class="lesson-editor-grid lesson-editor-grid--two">
              <label class="admin-field">
                <span>Mô tả bài học</span>
                <textarea v-model="lessonForm.descriptionVi" rows="4"></textarea>
              </label>

              <label class="admin-field">
                <span>Tóm tắt hiển thị</span>
                <textarea v-model="lessonForm.summaryVi" rows="4"></textarea>
              </label>

              <label class="admin-field lesson-editor-grid__full">
                <span>Mục tiêu học tập — mỗi mục một dòng</span>
                <textarea
                  v-model="lessonForm.objectives"
                  rows="4"
                  placeholder="Nhận diện lời chào cơ bản&#10;Giới thiệu tên ngắn gọn"
                ></textarea>
                <span v-if="objectivesPreview.length" class="lesson-editor-chip-list">
                  <small v-for="objective in objectivesPreview" :key="objective">{{ objective }}</small>
                </span>
              </label>
            </div>
          </section>

          <section class="lesson-editor-form-section">
            <div class="lesson-editor-form-section__heading">
              <span>3</span>
              <div>
                <h3>Thiết lập hiển thị</h3>
                <p>Thời lượng, vị trí, trạng thái và nhãn phân loại.</p>
              </div>
            </div>

            <div class="lesson-editor-grid lesson-editor-grid--three">
              <label class="admin-field">
                <span>Thời lượng dự kiến</span>
                <div class="lesson-editor-input-suffix">
                  <input v-model.number="lessonForm.estimatedMinutes" type="number" min="1" />
                  <span>phút</span>
                </div>
              </label>

              <label class="admin-field">
                <span>Thứ tự hiển thị</span>
                <input v-model.number="lessonForm.sortOrder" type="number" min="1" />
              </label>

              <div class="admin-field">
                <span>Trạng thái</span>
                <div class="lesson-editor-status-field">{{ lessonStatusLabel }}</div>
                <small>Trạng thái được thay đổi qua quy trình kiểm tra và xuất bản, không đổi trực tiếp tại biểu mẫu này.</small>
              </div>

              <label class="admin-field">
                <span>Cấp độ</span>
                <select v-model="lessonForm.level">
                  <option :value="LEARNING_LEVELS.BEGINNER">Sơ cấp</option>
                </select>
              </label>

              <label class="admin-field lesson-editor-grid__span-two">
                <span>Thẻ phân loại — cách nhau bằng dấu phẩy</span>
                <input v-model="lessonForm.tags" type="text" placeholder="giao tiếp, sơ cấp, nói" />
                <span v-if="tagsPreview.length" class="lesson-editor-chip-list">
                  <small v-for="tag in tagsPreview" :key="tag">{{ tag }}</small>
                </span>
              </label>
            </div>
          </section>

          <section class="lesson-editor-form-section">
            <div class="lesson-editor-form-section__heading">
              <span>4</span>
              <div>
                <h3>Ảnh bìa</h3>
                <p>Chọn ảnh tham chiếu dùng cho danh sách và trang chi tiết bài học.</p>
              </div>
            </div>
            <div class="admin-field">
              <ImagePicker v-model="lessonForm.coverImageSource" variant="card" />
            </div>
          </section>
        </div>

        <footer class="lesson-editor-actions">
          <p v-if="notice" class="admin-action-note" role="status">{{ notice }}</p>
          <AppButton type="button" :disabled="adminCmsStore.isSaving" @click="saveLesson">
            {{ adminCmsStore.isSaving ? 'Đang lưu...' : 'Lưu thông tin bài học' }}
          </AppButton>
        </footer>
      </template>

      <template v-else-if="activeTab === TAB_KEYS.QUESTIONS">
        <LessonQuestionList
          :questions="adminCmsStore.currentLessonContent.practiceQuestions"
          :is-loading="adminCmsStore.isLoading"
          :pending-item-id="adminCmsStore.pendingContentKey"
          @create="openCreateQuestion"
          @edit="openEditQuestion"
          @duplicate="duplicateQuestion"
          @delete="requestDeleteItem($event, TAB_KEYS.QUESTIONS)"
        />
      </template>

      <template v-else-if="activeTab === TAB_KEYS.IMAGES">
        <header class="lesson-editor-section-header">
          <div>
            <h2>Hình ảnh bài học</h2>
            <p>Chọn ảnh bìa từ thư viện hình ảnh đã được quản trị.</p>
          </div>
        </header>

        <div class="lesson-editor-image-layout">
          <div class="admin-field">
            <span>Ảnh bìa bài học</span>
            <ImagePicker v-model="lessonForm.coverImageSource" variant="card" />
          </div>

          <article class="lesson-editor-info-card">
            <h3>Chỉ lưu tham chiếu hình ảnh</h3>
            <p>Firestore chỉ lưu metadata <code>imageSource</code>, không lưu payload data URL hoặc base64.</p>
          </article>
        </div>

        <footer class="lesson-editor-actions">
          <AppButton type="button" :disabled="adminCmsStore.isSaving" @click="saveLesson">
            {{ adminCmsStore.isSaving ? 'Đang lưu...' : 'Lưu ảnh bìa' }}
          </AppButton>
        </footer>
      </template>

      <template v-else-if="activeTab === TAB_KEYS.PREVIEW">
        <header class="lesson-editor-section-header">
          <div>
            <h2>Kiểm tra trước khi xuất bản</h2>
            <p>Xem tổng quan dữ liệu và phát hiện phần còn thiếu trước khi đưa bài học đến người học.</p>
          </div>
        </header>

        <div class="lesson-editor-preview-grid">
          <article class="lesson-editor-preview-card">
            <h3>{{ lessonForm.titleVi || 'Bài học chưa có tiêu đề' }}</h3>
            <p>{{ lessonForm.titleHanzi }} <span v-if="lessonForm.pinyin">· {{ lessonForm.pinyin }}</span></p>
            <p>{{ lessonForm.summaryVi || lessonForm.descriptionVi || 'Chưa có mô tả bài học.' }}</p>

            <dl class="lesson-editor-summary-grid">
              <div><dt>Từ vựng</dt><dd>{{ contentSummary.vocabularies }}</dd></div>
              <div><dt>Mẫu câu</dt><dd>{{ contentSummary.patterns }}</dd></div>
              <div><dt>Hội thoại</dt><dd>{{ contentSummary.dialogues }}</dd></div>
              <div><dt>Câu hỏi</dt><dd>{{ contentSummary.questions }}</dd></div>
            </dl>

            <div class="lesson-editor-row-actions">
              <AppButton type="button" variant="secondary" @click="validateForPublish">
                Kiểm tra điều kiện xuất bản
              </AppButton>
              <AppButton
                v-if="hasPersistedLesson"
                :to="`/admin/lessons/${currentLessonId}/preview`"
                variant="secondary"
              >
                Mở bản xem trước
              </AppButton>
            </div>
          </article>

          <article class="lesson-editor-preview-card">
            <h3>Kết quả kiểm tra</h3>
            <template v-if="adminCmsStore.publishValidation">
              <p
                class="lesson-editor-validation-status"
                :class="{ 'is-valid': adminCmsStore.publishValidation.valid }"
              >
                {{ adminCmsStore.publishValidation.valid
                  ? 'Bài học đã sẵn sàng để xuất bản.'
                  : 'Bài học cần được bổ sung trước khi xuất bản.' }}
              </p>
              <ul v-if="adminCmsStore.publishValidation.errors.length">
                <li v-for="error in adminCmsStore.publishValidation.errors" :key="error">{{ error }}</li>
              </ul>
            </template>
            <p v-else>Nhấn “Kiểm tra điều kiện xuất bản” để tạo báo cáo.</p>
          </article>
        </div>

        <p v-if="notice" class="admin-action-note" role="status">{{ notice }}</p>
      </template>

      <template v-else>
        <header class="lesson-editor-section-header">
          <div>
            <h2>{{ activeTabConfig.label }}</h2>
            <p>Quản lý nội dung con của bài học. Mỗi mục được lưu riêng vào Firestore.</p>
          </div>
          <AppButton type="button" size="sm" @click="openCreateItem">Thêm mới</AppButton>
        </header>

        <div v-if="contentItems.length" class="lesson-editor-content-list">
          <article
            v-for="item in contentItems"
            :key="item.id"
            class="lesson-editor-content-row"
            :class="{ 'is-pending': adminCmsStore.pendingContentKey === item.id }"
          >
            <span class="lesson-editor-content-row__order">{{ item.sortOrder || '—' }}</span>
            <div>
              <h3>{{ contentTitle(item) }}</h3>
              <p>{{ contentDescription(item) }}</p>
              <small>Thứ tự mặc định: {{ item.sortOrder || 'Chưa đặt' }}</small>
            </div>
            <div class="lesson-editor-row-actions">
              <button type="button" :disabled="adminCmsStore.isSavingContent" @click="openEditItem(item)">
                Chỉnh sửa
              </button>
              <button
                type="button"
                class="is-danger"
                :disabled="adminCmsStore.isSavingContent"
                @click="requestDeleteItem(item)"
              >
                Xóa
              </button>
            </div>
          </article>
        </div>

        <div v-else class="lesson-editor-empty-state">
          <strong>Chưa có {{ activeTabConfig.label.toLocaleLowerCase('vi') }}.</strong>
          <p>Thêm nội dung đầu tiên để hoàn thiện bài học.</p>
          <AppButton type="button" size="sm" @click="openCreateItem">Thêm mới</AppButton>
        </div>
      </template>
    </section>

    <AppModal
      :open="itemModalOpen"
      :title="modalTitle"
      description="Nội dung được lưu trực tiếp vào Firestore."
      @close="itemModalOpen = false"
    >
      <div class="admin-form-stack">
        <template v-if="activeTab === TAB_KEYS.VOCABULARY">
          <label class="admin-field"><span>Chữ Hán</span><input v-model="itemDraft.hanzi" type="text" /></label>
          <label class="admin-field"><span>Pinyin</span><input v-model="itemDraft.pinyin" type="text" /></label>
          <label class="admin-field"><span>Nghĩa tiếng Việt</span><input v-model="itemDraft.meaningVi" type="text" /></label>
          <label class="admin-field"><span>Loại từ</span><input v-model="itemDraft.wordType" type="text" /></label>
          <label class="admin-field"><span>Ví dụ chữ Hán</span><input v-model="itemDraft.exampleHanzi" type="text" /></label>
          <label class="admin-field"><span>Pinyin của ví dụ</span><input v-model="itemDraft.examplePinyin" type="text" /></label>
          <label class="admin-field"><span>Nghĩa của ví dụ</span><input v-model="itemDraft.exampleMeaningVi" type="text" /></label>
          <div class="admin-field"><span>Hình minh họa</span><ImagePicker v-model="itemDraft.imageSource" variant="card" /></div>
        </template>

        <template v-else-if="activeTab === TAB_KEYS.PATTERNS">
          <label class="admin-field"><span>Mẫu câu chữ Hán</span><input v-model="itemDraft.patternHanzi" type="text" /></label>
          <label class="admin-field"><span>Pinyin</span><input v-model="itemDraft.patternPinyin" type="text" /></label>
          <label class="admin-field"><span>Nghĩa tiếng Việt</span><input v-model="itemDraft.meaningVi" type="text" /></label>
          <label class="admin-field"><span>Giải thích</span><textarea v-model="itemDraft.explanationVi" rows="3"></textarea></label>
          <label class="admin-field"><span>Ví dụ chữ Hán</span><input v-model="itemDraft.exampleHanzi" type="text" /></label>
          <label class="admin-field"><span>Pinyin của ví dụ</span><input v-model="itemDraft.examplePinyin" type="text" /></label>
          <label class="admin-field"><span>Nghĩa của ví dụ</span><input v-model="itemDraft.exampleMeaningVi" type="text" /></label>
        </template>

        <template v-else>
          <label class="admin-field"><span>Người nói</span><input v-model="itemDraft.speaker" type="text" /></label>
          <label class="admin-field"><span>Tên hiển thị người nói</span><input v-model="itemDraft.speakerLabelVi" type="text" /></label>
          <label class="admin-field"><span>Câu chữ Hán</span><input v-model="itemDraft.lineHanzi" type="text" /></label>
          <label class="admin-field"><span>Pinyin</span><input v-model="itemDraft.linePinyin" type="text" /></label>
          <label class="admin-field"><span>Nghĩa tiếng Việt</span><input v-model="itemDraft.lineMeaningVi" type="text" /></label>
        </template>

        <label class="admin-field">
          <span>Thứ tự mặc định</span>
          <input v-model.number="itemDraft.sortOrder" type="number" min="1" />
        </label>
        <p v-if="itemNotice" class="admin-action-note admin-action-note--error" role="alert">{{ itemNotice }}</p>
      </div>

      <template #footer>
        <AppButton type="button" variant="secondary" :disabled="adminCmsStore.isSavingContent" @click="itemModalOpen = false">
          Hủy
        </AppButton>
        <AppButton type="button" :disabled="adminCmsStore.isSavingContent" @click="saveItem">
          {{ adminCmsStore.isSavingContent ? 'Đang lưu...' : editingItem ? 'Lưu thay đổi' : 'Thêm nội dung' }}
        </AppButton>
      </template>
    </AppModal>

    <LessonQuestionDrawer
      :open="questionDrawerOpen"
      :question="editingQuestion"
      :next-sort-order="nextQuestionSortOrder"
      :is-saving="adminCmsStore.isSavingContent"
      @close="closeQuestionDrawer"
      @submit="saveQuestion"
    />

    <AppModal
      :open="Boolean(pendingDelete)"
      :title="deleteTitle()"
      description="Thao tác này xóa document nội dung và cập nhật lại bộ đếm của bài học."
      @close="pendingDelete = null"
    >
      <p>Bạn nên kiểm tra lại bản xem trước sau khi xóa.</p>
      <template #footer>
        <AppButton type="button" variant="secondary" :disabled="adminCmsStore.isSavingContent" @click="pendingDelete = null">
          Hủy
        </AppButton>
        <AppButton type="button" :disabled="adminCmsStore.isSavingContent" @click="confirmDeleteItem">
          {{ adminCmsStore.isSavingContent ? 'Đang xóa...' : 'Xóa nội dung' }}
        </AppButton>
      </template>
    </AppModal>
  </section>
</template>

<style scoped>
.lesson-editor-page {
  --lesson-border: #d4e5f4;
  --lesson-text: #17395e;
  --lesson-muted: #667b90;
  --lesson-blue: #1f69b2;
  --lesson-soft-blue: #eaf3ff;
}

.lesson-editor-save-status {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid #cce4d8;
  border-radius: 999px;
  background: #effaf4;
  color: #2e7453;
  font-size: 0.78rem;
  font-weight: 800;
}

.lesson-editor-save-status.is-dirty {
  border-color: #efd3a6;
  background: #fff7e8;
  color: #95601b;
}

.lesson-editor-tabs {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 10px 0 12px;
  background: var(--color-surface, #fffaf2);
  scrollbar-width: thin;
}

.lesson-editor-tabs button {
  flex: 0 0 auto;
  min-height: 40px;
  border: 1px solid var(--lesson-border);
  border-radius: 999px;
  background: #fff;
  color: var(--lesson-text);
  font-weight: 800;
  padding: 8px 14px;
  cursor: pointer;
}

.lesson-editor-tabs button.is-active {
  border-color: #b9d6f1;
  background: var(--lesson-soft-blue);
  color: #145da6;
}

.lesson-editor-card {
  padding: clamp(18px, 2.4vw, 28px);
  border: 1px solid var(--lesson-border);
  border-radius: 20px;
  background: #fffdf9;
}

.lesson-editor-section-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 20px;
}

.lesson-editor-section-header h2 {
  margin: 0 0 5px;
  font-size: 1.15rem;
}

.lesson-editor-section-header p {
  margin: 0;
  color: var(--lesson-muted);
}

.lesson-editor-form-sections {
  display: grid;
  gap: 16px;
}

.lesson-editor-form-section {
  padding: 20px;
  border: 1px solid var(--lesson-border);
  border-radius: 17px;
  background: #fff;
}

.lesson-editor-form-section__heading {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 18px;
}

.lesson-editor-form-section__heading > span {
  display: grid;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  place-items: center;
  border-radius: 999px;
  background: var(--lesson-soft-blue);
  color: var(--lesson-blue);
  font-weight: 800;
}

.lesson-editor-form-section__heading h3 {
  margin: 2px 0 4px;
  font-size: 1rem;
}

.lesson-editor-form-section__heading p {
  margin: 0;
  color: var(--lesson-muted);
  font-size: 0.85rem;
}

.lesson-editor-grid {
  display: grid;
  gap: 16px;
}

.lesson-editor-grid--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.lesson-editor-grid--three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.lesson-editor-grid__full {
  grid-column: 1 / -1;
}

.lesson-editor-grid__span-two {
  grid-column: span 2;
}

.lesson-editor-input-suffix {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  border: 1px solid #c9dff2;
  border-radius: 10px;
  background: #fff;
  overflow: hidden;
}

.lesson-editor-input-suffix input {
  border: 0 !important;
  border-radius: 0 !important;
}

.lesson-editor-input-suffix > span {
  padding: 0 12px;
  color: var(--lesson-muted);
  font-size: 0.8rem;
}

.lesson-editor-status-field {
  display: flex;
  align-items: center;
  min-height: 42px;
  box-sizing: border-box;
  border: 1px solid #c9dff2;
  border-radius: 10px;
  background: #f7fbff;
  color: #315d85;
  font-weight: 800;
  padding: 9px 12px;
}

.lesson-editor-chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 4px;
}

.lesson-editor-chip-list small {
  padding: 5px 9px;
  border-radius: 999px;
  background: #eef4fa;
  color: #4a657e;
}

.lesson-editor-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 20px;
}

.lesson-editor-actions .admin-action-note {
  margin-right: auto;
}

.lesson-editor-image-layout,
.lesson-editor-preview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(300px, 0.8fr);
  gap: 18px;
}

.lesson-editor-info-card,
.lesson-editor-preview-card {
  padding: 20px;
  border: 1px solid var(--lesson-border);
  border-radius: 17px;
  background: #fff;
}

.lesson-editor-info-card h3,
.lesson-editor-preview-card h3 {
  margin: 0 0 10px;
}

.lesson-editor-info-card p,
.lesson-editor-preview-card p {
  color: var(--lesson-muted);
  line-height: 1.55;
}

.lesson-editor-summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 18px 0;
}

.lesson-editor-summary-grid div {
  padding: 12px;
  border-radius: 12px;
  background: #f5f9fd;
  text-align: center;
}

.lesson-editor-summary-grid dt {
  color: var(--lesson-muted);
  font-size: 0.75rem;
}

.lesson-editor-summary-grid dd {
  margin: 5px 0 0;
  color: var(--lesson-blue);
  font-size: 1.3rem;
  font-weight: 800;
}

.lesson-editor-validation-status {
  padding: 10px 12px;
  border-radius: 11px;
  background: #fff3e5;
  color: #8a5a16 !important;
}

.lesson-editor-validation-status.is-valid {
  background: #eaf8f1;
  color: #2a7452 !important;
}

.lesson-editor-content-list {
  display: grid;
  gap: 10px;
}

.lesson-editor-content-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--lesson-border);
  border-radius: 15px;
  background: #fff;
}

.lesson-editor-content-row.is-pending {
  opacity: 0.58;
}

.lesson-editor-content-row__order {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 10px;
  background: var(--lesson-soft-blue);
  color: var(--lesson-blue);
  font-weight: 800;
}

.lesson-editor-content-row h3 {
  margin: 1px 0 5px;
  font-size: 1rem;
}

.lesson-editor-content-row p {
  margin: 0 0 7px;
  color: #4f667d;
}

.lesson-editor-content-row small {
  color: #7b8a98;
}

.lesson-editor-row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.lesson-editor-row-actions button {
  min-height: 34px;
  border: 1px solid #c8dff2;
  border-radius: 9px;
  background: #fff;
  color: #1d62a4;
  font-weight: 700;
  padding: 7px 10px;
  cursor: pointer;
}

.lesson-editor-row-actions button.is-danger {
  color: #a13a34;
}

.lesson-editor-row-actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.lesson-editor-empty-state {
  padding: 38px 20px;
  border: 1px dashed #bfd7eb;
  border-radius: 16px;
  background: #f9fcff;
  text-align: center;
  color: var(--lesson-muted);
}

.lesson-editor-empty-state strong {
  color: #244b70;
}

.lesson-editor-empty-state p {
  margin: 7px 0 15px;
}

@media (max-width: 1050px) {
  .lesson-editor-grid--three {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lesson-editor-image-layout,
  .lesson-editor-preview-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .lesson-editor-grid--two,
  .lesson-editor-grid--three {
    grid-template-columns: 1fr;
  }

  .lesson-editor-grid__span-two {
    grid-column: auto;
  }

  .lesson-editor-section-header,
  .lesson-editor-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .lesson-editor-actions .admin-action-note {
    margin-right: 0;
  }

  .lesson-editor-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lesson-editor-content-row {
    grid-template-columns: 1fr;
  }

  .lesson-editor-content-row__order {
    width: auto;
    height: auto;
    justify-self: start;
    padding: 5px 9px;
  }
}
</style>
