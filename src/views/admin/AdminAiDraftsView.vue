<script setup>
import { computed, onMounted, ref, watch } from 'vue'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminPagination from '../../components/admin/AdminPagination.vue'
import AdminToolbar from '../../components/admin/AdminToolbar.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { useClientPagination } from '../../composables/useClientPagination'
import { useToast } from '../../composables/useToast'
import {
  approveDraftAndPublishVocabulary,
  getEffectiveDraftValidation,
  listPendingDrafts,
  rejectDraft,
} from '../../services/firestore/ai-vocabulary-draft-service'
import { useAdminCmsStore } from '../../stores/admin-cms.store'
import { useAuthStore } from '../../stores/auth.store'

const PAGE_SIZE = 10
const MAX_EXAMPLES = 2
const DEFAULT_TOPIC_ID = 'other'
const EMPTY_VALUE = '—'

const WORD_TYPE_OPTIONS = Object.freeze([
  { value: 'noun', label: 'Danh từ' },
  { value: 'verb', label: 'Động từ' },
  { value: 'adjective', label: 'Tính từ' },
  { value: 'adverb', label: 'Trạng từ' },
  { value: 'phrase', label: 'Cụm từ' },
  { value: 'other', label: 'Khác' },
])

const AI_PROVIDER_LABELS = Object.freeze({
  cloudflare_workers_ai: 'Cloudflare Workers AI',
  openrouter_free: 'OpenRouter Free',
  huggingface_inference: 'Hugging Face Inference',
  manual_seed: 'Dữ liệu khởi tạo thủ công',
})

const LESSON_STATUS_LABELS = Object.freeze({
  published: 'Đã xuất bản',
  draft: 'Bản nháp',
  archived: 'Đã lưu trữ',
})

const authStore = useAuthStore()
const adminCmsStore = useAdminCmsStore()
const toast = useToast()

const drafts = ref([])
const draftForms = ref({})
const editingDraftIds = ref(new Set())

const processingDraftId = ref('')
const selectedDraftId = ref('')
const searchValue = ref('')

const isLoading = ref(false)
const errorMessage = ref('')

const selectedDraft = computed(() => {
  return drafts.value.find((draft) => draft.id === selectedDraftId.value) || null
})

const selectedDraftForm = computed(() => {
  const draftId = selectedDraft.value?.id
  return draftId ? draftForms.value[draftId] || null : null
})

const topicByIdMap = computed(() => {
  return new Map(
    adminCmsStore.topics.map((topic) => [topic.id, topic]),
  )
})

const lessonByIdMap = computed(() => {
  return new Map(
    adminCmsStore.lessons.map((lesson) => [lesson.id, lesson]),
  )
})

const lessonsByTopic = computed(() => {
  const groupedLessons = new Map()

  for (const lesson of adminCmsStore.lessons) {
    const topicId = cleanString(lesson.topicId) || DEFAULT_TOPIC_ID

    if (!groupedLessons.has(topicId)) {
      groupedLessons.set(topicId, [])
    }

    groupedLessons.get(topicId).push(lesson)
  }

  for (const lessons of groupedLessons.values()) {
    lessons.sort(compareLessons)
  }

  return groupedLessons
})

const validationByDraftId = computed(() => {
  const validationMap = new Map()

  for (const draft of drafts.value) {
    const form = draftForms.value[draft.id]

    const validation = form
      ? getEffectiveDraftValidation(draft, {
          ...form,
          suggestedLessonId: form.lessonId,
          examples: draftExamplesForWrite(form.examples),
        })
      : draft.effectiveValidation || getEffectiveDraftValidation(draft)

    validationMap.set(draft.id, validation)
  }

  return validationMap
})

const rows = computed(() => {
  const query = normalizeSearchText(searchValue.value)

  if (!query) {
    return drafts.value
  }

  return drafts.value.filter((draft) => {
    const form = draftForms.value[draft.id]

    const searchableText = [
      draft.hanzi,
      draft.pinyin,
      draft.meaningVi,
      draft.query,
      draft.aiProvider,
      draftSourceLabel(draft),
      form?.hanzi,
      form?.pinyin,
      form?.meaningVi,
      topicLabel(form?.suggestedTopicId || draft.suggestedTopicId),
      lessonLabel(form?.lessonId || draft.suggestedLessonId),
    ]
      .map(cleanString)
      .filter(Boolean)
      .join(' ')

    return normalizeSearchText(searchableText).includes(query)
  })
})

const {
  currentPage,
  pageSize,
  pageCount,
  totalItems,
  paginatedItems,
  setPage,
  resetPage,
} = useClientPagination(rows, {
  pageSize: PAGE_SIZE,
})

const selectedApproveDisabledReason = computed(() => {
  return selectedDraft.value
    ? approveDisabledReason(selectedDraft.value)
    : ''
})

watch(searchValue, () => {
  resetPage()
})

watch(
  [rows, pageCount],
  ([items, totalPages]) => {
    if (!items.length) {
      selectedDraftId.value = ''
      return
    }

    if (totalPages > 0 && currentPage.value > totalPages) {
      setPage(totalPages)
    }

    const selectedDraftStillExists = items.some(
      (draft) => draft.id === selectedDraftId.value,
    )

    if (!selectedDraftStillExists) {
      selectedDraftId.value = items[0].id
    }
  },
  {
    immediate: true,
  },
)

async function loadDrafts() {
  isLoading.value = true
  errorMessage.value = ''

  try {
    const [pendingDrafts] = await Promise.all([
      listPendingDrafts(),
      adminCmsStore.fetchTopics({
        includeArchived: true,
      }),
      adminCmsStore.fetchLessons({
        includeArchived: true,
      }),
    ])

    drafts.value = Array.isArray(pendingDrafts)
      ? pendingDrafts
      : []

    hydrateDraftForms(drafts.value)
  } catch (error) {
    errorMessage.value = getErrorMessage(
      error,
      'Không thể tải danh sách bản nháp AI.',
    )

    toast.error(
      'Không thể tải dữ liệu',
      errorMessage.value,
    )
  } finally {
    isLoading.value = false
  }
}

function hydrateDraftForms(items) {
  const forms = {}
  const editableDraftIds = new Set()

  for (const draft of items) {
    forms[draft.id] = createDraftForm(draft)

    if (!cleanString(draft.suggestedLessonId)) {
      editableDraftIds.add(draft.id)
    }
  }

  draftForms.value = forms
  editingDraftIds.value = editableDraftIds
}

function createDraftForm(draft) {
  return {
    hanzi: cleanString(draft?.hanzi),
    pinyin: cleanString(draft?.pinyin),
    meaningVi: cleanString(draft?.meaningVi),
    wordType: cleanString(draft?.wordType) || 'other',
    suggestedTopicId:
      cleanString(draft?.suggestedTopicId) || DEFAULT_TOPIC_ID,
    lessonId: cleanString(draft?.suggestedLessonId),
    examples: normalizeDraftExamplesForForm(draft?.examples),
  }
}

function normalizeDraftExamplesForForm(examples) {
  const normalizedExamples = Array.isArray(examples)
    ? examples
        .slice(0, MAX_EXAMPLES)
        .map((example) => ({
          zh: cleanString(example?.zh || example?.hanzi),
          pinyin: cleanString(example?.pinyin),
          vi: cleanString(example?.vi || example?.meaningVi),
        }))
    : []

  while (normalizedExamples.length < MAX_EXAMPLES) {
    normalizedExamples.push({
      zh: '',
      pinyin: '',
      vi: '',
    })
  }

  return normalizedExamples
}

function cleanString(value) {
  return String(value ?? '').trim()
}

function normalizeSearchText(value) {
  return cleanString(value).toLocaleLowerCase('vi-VN')
}

function getErrorMessage(error, fallbackMessage) {
  const message = cleanString(error?.message)
  return message || fallbackMessage
}

function compareLessons(firstLesson, secondLesson) {
  const firstStatusOrder = firstLesson.status === 'published' ? 0 : 1
  const secondStatusOrder = secondLesson.status === 'published' ? 0 : 1

  if (firstStatusOrder !== secondStatusOrder) {
    return firstStatusOrder - secondStatusOrder
  }

  const firstTitle = cleanString(
    firstLesson.titleVi || firstLesson.title || firstLesson.id,
  )

  const secondTitle = cleanString(
    secondLesson.titleVi || secondLesson.title || secondLesson.id,
  )

  return firstTitle.localeCompare(secondTitle, 'vi')
}

function confidenceLabel(confidence) {
  switch (confidence) {
    case 'high':
      return 'Cao'

    case 'medium':
      return 'Trung bình'

    case 'low':
      return 'Thấp'

    default:
      return cleanString(confidence) || EMPTY_VALUE
  }
}

function confidenceClass(confidence) {
  switch (confidence) {
    case 'high':
      return 'admin-confidence--high'

    case 'medium':
      return 'admin-confidence--medium'

    case 'low':
      return 'admin-confidence--low'

    default:
      return ''
  }
}

function draftSourceLabel(draft) {
  if (!draft?.aiProvider && draft?.createdBy === 'gemini') {
    return 'Bản nháp Gemini cũ'
  }

  if (draft?.createdBy === 'external_ai') {
    const providerLabel =
      AI_PROVIDER_LABELS[draft.aiProvider]
      || cleanString(draft.aiProvider)
      || 'Nhà cung cấp không xác định'

    return `AI bên ngoài · ${providerLabel}`
  }

  if (draft?.createdBy === 'manual_seed') {
    return 'Dữ liệu khởi tạo thủ công'
  }

  return cleanString(draft?.createdBy) || 'Không xác định được nguồn'
}

function topicLabel(topicId) {
  const normalizedTopicId = cleanString(topicId)

  if (!normalizedTopicId) {
    return EMPTY_VALUE
  }

  if (normalizedTopicId === DEFAULT_TOPIC_ID) {
    return 'Khác / chưa phân loại'
  }

  const topic = topicByIdMap.value.get(normalizedTopicId)

  return (
    cleanString(topic?.titleVi || topic?.title)
    || normalizedTopicId
  )
}

function lessonById(lessonId) {
  return lessonByIdMap.value.get(cleanString(lessonId)) || null
}

function lessonLabel(lessonId) {
  const normalizedLessonId = cleanString(lessonId)

  if (!normalizedLessonId) {
    return 'Chưa chọn bài học'
  }

  const lesson = lessonById(normalizedLessonId)

  return (
    cleanString(lesson?.titleVi || lesson?.title)
    || normalizedLessonId
  )
}

function lessonStatusLabel(status) {
  return LESSON_STATUS_LABELS[status]
    || cleanString(status)
    || 'Không xác định'
}

function selectableLessonsForDraft(draft) {
  const form = draftForms.value[draft.id]
  const topicId = cleanString(form?.suggestedTopicId)

  const topicLessons = lessonsByTopic.value.get(topicId)

  if (topicLessons?.length) {
    return topicLessons
  }

  return [...adminCmsStore.lessons].sort(compareLessons)
}

function selectDraft(draft) {
  selectedDraftId.value = cleanString(draft?.id)
}

function isDraftEditing(draftId) {
  return editingDraftIds.value.has(draftId)
}

function enableDraftEditing(draftId) {
  editingDraftIds.value = new Set([
    ...editingDraftIds.value,
    draftId,
  ])
}

function disableDraftEditing(draftId) {
  const nextEditingDraftIds = new Set(editingDraftIds.value)
  nextEditingDraftIds.delete(draftId)

  editingDraftIds.value = nextEditingDraftIds
}

function resetDraftForm(draft) {
  draftForms.value = {
    ...draftForms.value,
    [draft.id]: createDraftForm(draft),
  }
}

function handleTopicChange(draft) {
  const form = draftForms.value[draft.id]

  if (!form) {
    return
  }

  const selectedLesson = lessonById(form.lessonId)

  if (
    selectedLesson
    && cleanString(selectedLesson.topicId)
      !== cleanString(form.suggestedTopicId)
  ) {
    form.lessonId = ''
  }
}

function effectiveValidation(draft) {
  return (
    validationByDraftId.value.get(draft?.id)
    || draft?.effectiveValidation
    || getEffectiveDraftValidation(draft)
  )
}

function draftValidationInvalid(draft) {
  return !effectiveValidation(draft).accepted
}

function duplicateWarning(draft) {
  return cleanString(
    draft?.duplicateOfficialVocabularyId
    || draft?.officialDuplicateId
    || draft?.duplicateVocabularyId,
  )
}

function validationSummary(draft) {
  const validation = effectiveValidation(draft)

  if (!validation.schemaValid) {
    return 'Không hợp lệ'
  }

  if (
    validation.semanticReviewRequired
    || validation.status === 'requires_review'
  ) {
    return 'Cần xác minh nghĩa'
  }

  if (
    !validation.autoChecksPassed
    || !validation.accepted
  ) {
    return 'Có dấu hiệu sai lệch nghĩa'
  }

  return 'Đạt kiểm tra tự động'
}

function approveDisabledReason(draft) {
  const form = draftForms.value[draft.id]

  if (!form) {
    return 'Không tìm thấy dữ liệu chỉnh sửa của bản nháp này.'
  }

  if (!cleanString(authStore.user?.uid)) {
    return 'Không xác định được tài khoản quản trị viên.'
  }

  if (draftValidationInvalid(draft)) {
    return 'Bản nháp chưa vượt qua bước kiểm tra ngữ nghĩa nên chưa thể duyệt.'
  }

  if (
    duplicateWarning(draft)
    && !draft.duplicateResolved
  ) {
    return 'Có cảnh báo trùng với từ vựng chính thức. Vui lòng xử lý cảnh báo trước khi duyệt.'
  }

  if (!cleanString(form.lessonId)) {
    return 'Vui lòng chọn bài học trước khi duyệt.'
  }

  const targetLesson = lessonById(form.lessonId)

  if (!targetLesson) {
    return 'Không tìm thấy bài học đã chọn.'
  }

  if (targetLesson.status !== 'published') {
    return 'Bài học đích phải ở trạng thái đã xuất bản.'
  }

  if (!cleanString(form.hanzi)) {
    return 'Vui lòng nhập chữ Hán.'
  }

  if (!cleanString(form.pinyin)) {
    return 'Vui lòng nhập pinyin.'
  }

  if (!cleanString(form.meaningVi)) {
    return 'Vui lòng nhập nghĩa tiếng Việt.'
  }

  return ''
}

function formIsValidForApprove(draft) {
  return !approveDisabledReason(draft)
}

function draftExamplesForWrite(formExamples = []) {
  return formExamples
    .slice(0, MAX_EXAMPLES)
    .map((example) => ({
      zh: cleanString(example.zh),
      pinyin: cleanString(example.pinyin),
      vi: cleanString(example.vi),
    }))
    .filter((example) => example.zh && example.vi)
}

function vocabularyExamplesForWrite(formExamples = []) {
  return draftExamplesForWrite(formExamples).map((example) => ({
    hanzi: example.zh,
    pinyin: example.pinyin,
    meaningVi: example.vi,
  }))
}

function buildVocabularyPayload(draft) {
  const form = draftForms.value[draft.id]

  return {
    hanzi: cleanString(form.hanzi),
    pinyin: cleanString(form.pinyin),
    meaningVi: cleanString(form.meaningVi),
    wordType: cleanString(form.wordType) || 'other',
    examples: vocabularyExamplesForWrite(form.examples),
  }
}

function buildApproveOverrides(draft) {
  const form = draftForms.value[draft.id]
  const lessonId = cleanString(form.lessonId)

  return {
    hanzi: cleanString(form.hanzi),
    pinyin: cleanString(form.pinyin),
    meaningVi: cleanString(form.meaningVi),
    wordType: cleanString(form.wordType) || 'other',
    suggestedTopicId:
      cleanString(form.suggestedTopicId) || DEFAULT_TOPIC_ID,
    suggestedLessonId: lessonId,
    examples: draftExamplesForWrite(form.examples),
    confidence: cleanString(draft.confidence) || 'medium',
    publishedLessonId: lessonId,
    targetLessonId: lessonId,
  }
}

function removeDraftFromList(draftId) {
  drafts.value = drafts.value.filter(
    (draft) => draft.id !== draftId,
  )

  const nextDraftForms = {
    ...draftForms.value,
  }

  delete nextDraftForms[draftId]
  draftForms.value = nextDraftForms

  const nextEditingDraftIds = new Set(editingDraftIds.value)
  nextEditingDraftIds.delete(draftId)

  editingDraftIds.value = nextEditingDraftIds
}

async function handleApprove(draft) {
  const validationMessage = approveDisabledReason(draft)

  if (validationMessage) {
    enableDraftEditing(draft.id)

    toast.warning(
      'Chưa thể duyệt',
      validationMessage,
    )

    return
  }

  processingDraftId.value = draft.id

  try {
    const form = draftForms.value[draft.id]
    const lessonId = cleanString(form.lessonId)
    const vocabularyPayload = buildVocabularyPayload(draft)

    await approveDraftAndPublishVocabulary({
      draftId: draft.id,
      adminUid: authStore.user?.uid,
      lessonId,
      overrides: {
        ...buildApproveOverrides(draft),
        ...vocabularyPayload,
      },
    })

    removeDraftFromList(draft.id)

    toast.success(
      'Đã duyệt và xuất bản',
      `${vocabularyPayload.hanzi} — ${vocabularyPayload.meaningVi}`,
    )
  } catch (error) {
    toast.error(
      'Không thể duyệt và xuất bản',
      getErrorMessage(
        error,
        'Đã xảy ra lỗi khi duyệt bản nháp.',
      ),
    )
  } finally {
    processingDraftId.value = ''
  }
}

async function handleReject(draft) {
  processingDraftId.value = draft.id

  try {
    await rejectDraft(draft.id, {
      actorUid: authStore.user?.uid,
      reason: 'admin_rejected',
    })

    removeDraftFromList(draft.id)

    toast.success(
      'Đã từ chối bản nháp',
      `${cleanString(draft.hanzi) || EMPTY_VALUE} — ${
        cleanString(draft.meaningVi) || EMPTY_VALUE
      }`,
    )
  } catch (error) {
    toast.error(
      'Không thể từ chối bản nháp',
      getErrorMessage(
        error,
        'Đã xảy ra lỗi khi từ chối bản nháp.',
      ),
    )
  } finally {
    processingDraftId.value = ''
  }
}

onMounted(loadDrafts)
</script>

<template>
  <section class="admin-page admin-ai-drafts-review">
    <AdminPageHeader
      title="Duyệt bản nháp AI"
      description="Kiểm tra các bản nháp từ vựng do hệ thống AI đề xuất. Luồng giao dịch xuất bản của Phase 2A được giữ nguyên; giao diện chỉ xác minh điều kiện trước khi thực hiện phê duyệt."
    >
      <AppButton
        type="button"
        variant="secondary"
        size="md"
        :disabled="isLoading"
        @click="loadDrafts"
      >
        {{ isLoading ? 'Đang tải…' : 'Tải lại' }}
      </AppButton>
    </AdminPageHeader>

    <AdminToolbar
      v-model:search-value="searchValue"
      search-label="Tìm trong danh sách bản nháp"
      search-placeholder="Tìm chữ Hán, pinyin, nghĩa, truy vấn hoặc nhà cung cấp…"
    />

    <p
      v-if="errorMessage"
      class="admin-action-note admin-action-note--error"
      role="alert"
    >
      {{ errorMessage }}
    </p>

    <p
      v-else-if="isLoading"
      class="admin-action-note"
      role="status"
      aria-live="polite"
    >
      Đang tải danh sách bản nháp AI…
    </p>

    <p
      v-else-if="!rows.length"
      class="admin-action-note"
      role="status"
    >
      Không có bản nháp nào đang chờ duyệt.
    </p>

    <div
      v-else
      class="admin-ai-drafts-review__layout"
    >
      <section
        class="admin-panel admin-ai-drafts-review__list"
        aria-label="Danh sách bản nháp AI"
      >
        <header class="admin-ai-drafts-review__section-header">
          <h2>Bản nháp chờ duyệt</h2>
          <span>{{ totalItems }} bản nháp</span>
        </header>

        <button
          v-for="draft in paginatedItems"
          :key="draft.id"
          type="button"
          class="admin-ai-drafts-review__row"
          :class="{
            'admin-ai-drafts-review__row--active':
              selectedDraftId === draft.id,
          }"
          :aria-pressed="selectedDraftId === draft.id"
          @click="selectDraft(draft)"
        >
          <span class="admin-ai-drafts-review__row-main">
            <strong>
              {{
                draftForms[draft.id]?.hanzi
                || draft.hanzi
                || EMPTY_VALUE
              }}
            </strong>

            <small>
              {{
                draftForms[draft.id]?.meaningVi
                || draft.meaningVi
                || draft.query
                || 'Không có nghĩa hoặc truy vấn gốc'
              }}
            </small>
          </span>

          <span class="admin-ai-drafts-review__row-meta">
            <em
              :class="
                draftValidationInvalid(draft)
                  ? 'is-invalid'
                  : 'is-valid'
              "
            >
              {{ validationSummary(draft) }}
            </em>

            <em>
              {{
                lessonLabel(
                  draftForms[draft.id]?.lessonId
                  || draft.suggestedLessonId,
                )
              }}
            </em>
          </span>
        </button>

        <AdminPagination
          :current-page="currentPage"
          :page-count="pageCount"
          :total-items="totalItems"
          :page-size="pageSize"
          @page="setPage"
        />
      </section>

      <aside
        class="admin-panel admin-ai-drafts-review__detail"
        aria-label="Chi tiết bản nháp AI"
      >
        <p
          v-if="!selectedDraft"
          class="admin-action-note"
        >
          Chọn một bản nháp để xem chi tiết và thực hiện phê duyệt.
        </p>

        <template v-else>
          <header class="admin-ai-drafts-review__detail-header">
            <div class="admin-ai-drafts-review__detail-title">
              <p class="admin-ai-drafts-review__eyebrow">
                Truy vấn gốc:
                {{ selectedDraft.query || 'Không có dữ liệu' }}
              </p>

              <h2>
                {{
                  selectedDraftForm?.hanzi
                  || selectedDraft.hanzi
                  || EMPTY_VALUE
                }}
              </h2>

              <p>
                {{
                  selectedDraftForm?.pinyin
                  || selectedDraft.pinyin
                  || EMPTY_VALUE
                }}
                ·
                {{
                  selectedDraftForm?.meaningVi
                  || selectedDraft.meaningVi
                  || EMPTY_VALUE
                }}
              </p>
            </div>

            <span
              class="admin-confidence-label"
              :class="confidenceClass(selectedDraft.confidence)"
            >
              {{ confidenceLabel(selectedDraft.confidence) }}
            </span>
          </header>

          <dl class="admin-ai-drafts-review__meta">
            <div>
              <dt>Nguồn dữ liệu</dt>
              <dd>{{ draftSourceLabel(selectedDraft) }}</dd>
            </div>

            <div>
              <dt>Kết quả kiểm tra</dt>
              <dd>{{ validationSummary(selectedDraft) }}</dd>
            </div>

            <div>
              <dt>Chủ đề</dt>
              <dd>
                {{
                  topicLabel(
                    selectedDraftForm?.suggestedTopicId
                    || selectedDraft.suggestedTopicId,
                  )
                }}
              </dd>
            </div>

            <div>
              <dt>Bài học đích</dt>
              <dd>
                {{
                  lessonLabel(
                    selectedDraftForm?.lessonId
                    || selectedDraft.suggestedLessonId,
                  )
                }}
              </dd>
            </div>
          </dl>

          <p
            v-if="duplicateWarning(selectedDraft)"
            class="admin-action-note admin-action-note--warning"
          >
            Có khả năng trùng với từ vựng chính thức:
            {{ duplicateWarning(selectedDraft) }}.
          </p>

          <p
            v-if="selectedApproveDisabledReason"
            class="admin-action-note admin-action-note--warning"
          >
            {{ selectedApproveDisabledReason }}
          </p>

          <div
            v-if="selectedDraftForm"
            class="admin-form-stack admin-ai-drafts-review__form"
          >
            <div class="admin-form-grid">
              <label class="admin-field">
                <span>Chữ Hán</span>

                <input
                  v-model="selectedDraftForm.hanzi"
                  type="text"
                  autocomplete="off"
                  :disabled="
                    !isDraftEditing(selectedDraft.id)
                    || processingDraftId === selectedDraft.id
                  "
                />
              </label>

              <label class="admin-field">
                <span>Pinyin</span>

                <input
                  v-model="selectedDraftForm.pinyin"
                  type="text"
                  autocomplete="off"
                  :disabled="
                    !isDraftEditing(selectedDraft.id)
                    || processingDraftId === selectedDraft.id
                  "
                />
              </label>

              <label class="admin-field">
                <span>Nghĩa tiếng Việt</span>

                <input
                  v-model="selectedDraftForm.meaningVi"
                  type="text"
                  autocomplete="off"
                  :disabled="
                    !isDraftEditing(selectedDraft.id)
                    || processingDraftId === selectedDraft.id
                  "
                />
              </label>

              <label class="admin-field">
                <span>Loại từ</span>

                <select
                  v-model="selectedDraftForm.wordType"
                  :disabled="
                    !isDraftEditing(selectedDraft.id)
                    || processingDraftId === selectedDraft.id
                  "
                >
                  <option
                    v-for="option in WORD_TYPE_OPTIONS"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </option>
                </select>
              </label>

              <label class="admin-field">
                <span>Chủ đề</span>

                <select
                  v-model="selectedDraftForm.suggestedTopicId"
                  :disabled="
                    !isDraftEditing(selectedDraft.id)
                    || processingDraftId === selectedDraft.id
                  "
                  @change="handleTopicChange(selectedDraft)"
                >
                  <option :value="DEFAULT_TOPIC_ID">
                    Khác / chưa phân loại
                  </option>

                  <option
                    v-for="topic in adminCmsStore.topics"
                    :key="topic.id"
                    :value="topic.id"
                  >
                    {{
                      topic.titleVi
                      || topic.title
                      || topic.id
                    }}
                  </option>
                </select>
              </label>

              <label class="admin-field">
                <span>Bài học để xuất bản</span>

                <select
                  v-model="selectedDraftForm.lessonId"
                  :disabled="
                    !isDraftEditing(selectedDraft.id)
                    || processingDraftId === selectedDraft.id
                  "
                >
                  <option value="">
                    Chọn bài học đã xuất bản trước khi duyệt
                  </option>

                  <option
                    v-for="lesson in selectableLessonsForDraft(selectedDraft)"
                    :key="lesson.id"
                    :value="lesson.id"
                    :disabled="lesson.status !== 'published'"
                  >
                    {{
                      lesson.titleVi
                      || lesson.title
                      || lesson.id
                    }}
                    ·
                    {{ lessonStatusLabel(lesson.status) }}
                  </option>
                </select>
              </label>
            </div>

            <section class="admin-ai-drafts-review__examples">
              <header class="admin-ai-drafts-review__section-header">
                <h3>Ví dụ sử dụng</h3>
                <span>Chỉ lưu tối đa 2 ví dụ hợp lệ</span>
              </header>

              <div
                v-for="(example, index) in selectedDraftForm.examples"
                :key="`${selectedDraft.id}-example-${index}`"
                class="admin-form-grid admin-ai-drafts-review__example-row"
              >
                <label class="admin-field">
                  <span>Tiếng Trung #{{ index + 1 }}</span>

                  <input
                    v-model="example.zh"
                    type="text"
                    autocomplete="off"
                    :disabled="
                      !isDraftEditing(selectedDraft.id)
                      || processingDraftId === selectedDraft.id
                    "
                  />
                </label>

                <label class="admin-field">
                  <span>Pinyin #{{ index + 1 }}</span>

                  <input
                    v-model="example.pinyin"
                    type="text"
                    autocomplete="off"
                    :disabled="
                      !isDraftEditing(selectedDraft.id)
                      || processingDraftId === selectedDraft.id
                    "
                  />
                </label>

                <label class="admin-field">
                  <span>Tiếng Việt #{{ index + 1 }}</span>

                  <input
                    v-model="example.vi"
                    type="text"
                    autocomplete="off"
                    :disabled="
                      !isDraftEditing(selectedDraft.id)
                      || processingDraftId === selectedDraft.id
                    "
                  />
                </label>
              </div>
            </section>
          </div>

          <div class="admin-row-actions admin-ai-drafts-review__actions">
            <AppButton
              v-if="!isDraftEditing(selectedDraft.id)"
              type="button"
              variant="secondary"
              size="sm"
              :disabled="processingDraftId === selectedDraft.id"
              @click="enableDraftEditing(selectedDraft.id)"
            >
              Chỉnh sửa
            </AppButton>

            <template v-else>
              <AppButton
                type="button"
                variant="secondary"
                size="sm"
                :disabled="processingDraftId === selectedDraft.id"
                @click="resetDraftForm(selectedDraft)"
              >
                Hoàn tác
              </AppButton>

              <AppButton
                type="button"
                variant="secondary"
                size="sm"
                :disabled="
                  processingDraftId === selectedDraft.id
                  || !formIsValidForApprove(selectedDraft)
                "
                @click="disableDraftEditing(selectedDraft.id)"
              >
                Hoàn tất chỉnh sửa
              </AppButton>
            </template>

            <AppButton
              type="button"
              size="sm"
              :title="
                selectedApproveDisabledReason
                || 'Duyệt và xuất bản từ vựng'
              "
              :disabled="
                processingDraftId === selectedDraft.id
                || !formIsValidForApprove(selectedDraft)
              "
              @click="handleApprove(selectedDraft)"
            >
              {{
                processingDraftId === selectedDraft.id
                  ? 'Đang xử lý…'
                  : 'Duyệt và xuất bản'
              }}
            </AppButton>

            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              :disabled="processingDraftId === selectedDraft.id"
              @click="handleReject(selectedDraft)"
            >
              Từ chối
            </AppButton>
          </div>
        </template>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.admin-ai-drafts-review {
  display: grid;
  gap: 1rem;
}

.admin-ai-drafts-review__layout {
  display: grid;
  grid-template-columns:
    minmax(18rem, 0.9fr)
    minmax(0, 1.4fr);
  gap: 1rem;
  align-items: start;
}

.admin-ai-drafts-review__list,
.admin-ai-drafts-review__detail {
  display: grid;
  min-width: 0;
  gap: 0.85rem;
}

.admin-ai-drafts-review__section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.admin-ai-drafts-review__section-header h2,
.admin-ai-drafts-review__section-header h3 {
  margin: 0;
  color: var(--color-ink);
}

.admin-ai-drafts-review__section-header span {
  color: var(--color-text-muted, #6b7280);
  font-size: 0.85rem;
  font-weight: 800;
}

.admin-ai-drafts-review__row {
  display: grid;
  width: 100%;
  min-width: 0;
  gap: 0.55rem;
  padding: 0.8rem;
  border: 1px solid var(--color-border);
  border-radius: 0.85rem;
  background: rgba(255, 253, 248, 0.95);
  color: var(--color-ink);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease,
    box-shadow 160ms ease,
    transform 160ms ease;
}

.admin-ai-drafts-review__row:hover {
  border-color: rgba(30, 99, 182, 0.5);
  box-shadow: 0 0.4rem 1rem rgba(15, 23, 42, 0.07);
  transform: translateY(-1px);
}

.admin-ai-drafts-review__row:focus-visible {
  outline: 3px solid rgba(30, 99, 182, 0.28);
  outline-offset: 2px;
}

.admin-ai-drafts-review__row--active {
  border-color: #1e63b6;
  background: var(--color-soft-blue);
}

.admin-ai-drafts-review__row-main,
.admin-ai-drafts-review__row-meta {
  display: grid;
  min-width: 0;
  gap: 0.25rem;
}

.admin-ai-drafts-review__row-main strong {
  font-size: 1.05rem;
}

.admin-ai-drafts-review__row-main small,
.admin-ai-drafts-review__row-meta em {
  color: var(--color-text-muted, #6b7280);
  font-style: normal;
  overflow-wrap: anywhere;
}

.admin-ai-drafts-review__row-meta .is-valid {
  color: #23714b;
}

.admin-ai-drafts-review__row-meta .is-invalid {
  color: #b42318;
}

.admin-ai-drafts-review__detail-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.admin-ai-drafts-review__detail-title {
  display: grid;
  min-width: 0;
  gap: 0.25rem;
}

.admin-ai-drafts-review__detail-header h2,
.admin-ai-drafts-review__detail-header p {
  margin: 0;
  overflow-wrap: anywhere;
}

.admin-ai-drafts-review__eyebrow {
  color: var(--color-text-muted, #6b7280);
  font-size: 0.83rem;
  font-weight: 800;
}

.admin-ai-drafts-review__meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0;
}

.admin-ai-drafts-review__meta div {
  min-width: 0;
  padding: 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: 0.75rem;
  background: var(--color-surface-muted, #f8fafc);
}

.admin-ai-drafts-review__meta dt {
  color: var(--color-text-muted, #6b7280);
  font-size: 0.75rem;
  font-weight: 800;
  text-transform: uppercase;
}

.admin-ai-drafts-review__meta dd {
  margin: 0.25rem 0 0;
  overflow-wrap: anywhere;
}

.admin-ai-drafts-review__form,
.admin-ai-drafts-review__examples {
  display: grid;
  gap: 0.8rem;
}

.admin-ai-drafts-review__example-row {
  padding: 0.8rem;
  border: 1px solid var(--color-border);
  border-radius: 0.8rem;
  background: var(--color-surface-muted, #f8fafc);
}

.admin-ai-drafts-review__actions {
  justify-content: flex-end;
}

@media (max-width: 980px) {
  .admin-ai-drafts-review__layout,
  .admin-ai-drafts-review__meta {
    grid-template-columns: 1fr;
  }

  .admin-ai-drafts-review__detail-header,
  .admin-ai-drafts-review__actions {
    align-items: stretch;
    flex-direction: column;
  }
}

@media (max-width: 640px) {
  .admin-ai-drafts-review__section-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .admin-ai-drafts-review__row {
    padding: 0.75rem;
  }

  .admin-ai-drafts-review__actions :deep(.app-button) {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .admin-ai-drafts-review__row {
    transition: none;
  }

  .admin-ai-drafts-review__row:hover {
    transform: none;
  }
}
</style>