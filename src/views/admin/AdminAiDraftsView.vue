<script setup>
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminPagination from '../../components/admin/AdminPagination.vue'
import AdminToolbar from '../../components/admin/AdminToolbar.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { useClientPagination } from '../../composables/useClientPagination'
import { useToast } from '../../composables/useToast'
import {
  archiveVocabularyDraft,
  approveDraftAndPublishVocabulary,
  deleteVocabularyDraft,
  getEffectiveDraftValidation,
  getDraftCompatibilityIssue,
  listPendingDrafts,
  rejectDraft,
  saveVocabularyDraftEdits,
} from '../../services/firestore/ai-vocabulary-draft-service'
import {
  hasDraftValidationErrors,
  resolvePandaDraftWorkflowState,
} from '../../services/ai/hanyu-panda/panda-draft-workflow'
import {
  filterPublishedLessons,
  filterPublishedTopics,
  getLessonLifecycleStatus,
  isPublishedTopic,
} from '../../services/firestore/admin-topic-lesson-lifecycle'
import { useAdminCmsStore } from '../../stores/admin-cms.store'
import { useAuthStore } from '../../stores/auth.store'

const PAGE_SIZE = 20
const MAX_EXAMPLES = 2
const DEFAULT_TOPIC_ID = 'other'
const EMPTY_VALUE = '—'
const IS_DEVELOPMENT = Boolean(import.meta.env?.DEV)
const ACTIVE_DRAFT_REVIEW_STATUSES = new Set(['pending', 'requires_review'])

const WORKFLOW_FILTERS = Object.freeze([
  { value: 'processing', label: 'Tất cả đang xử lý' },
  { value: 'needs_review', label: 'Cần kiểm duyệt' },
  { value: 'needs_edit', label: 'Cần chỉnh sửa' },
  { value: 'ready', label: 'Sẵn sàng' },
])

const CONFIDENCE_OPTIONS = Object.freeze([
  { value: '', label: 'Tất cả mức tin cậy' },
  { value: 'high', label: 'Tin cậy cao' },
  { value: 'medium', label: 'Tin cậy trung bình' },
  { value: 'low', label: 'Tin cậy thấp' },
])

const SORT_OPTIONS = Object.freeze([
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'priority', label: 'Ưu tiên xử lý' },
  { value: 'low_confidence', label: 'Tin cậy thấp trước' },
])

const REJECTION_REASON_OPTIONS = Object.freeze([
  { value: 'wrong_meaning', label: 'Sai nghĩa' },
  { value: 'wrong_hanzi', label: 'Sai chữ Hán' },
  { value: 'wrong_pinyin', label: 'Sai pinyin' },
  { value: 'duplicate', label: 'Trùng dữ liệu' },
  { value: 'not_suitable', label: 'Không phù hợp nội dung học' },
  { value: 'other', label: 'Khác' },
])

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

const VALIDATION_REASON_LABELS = Object.freeze({
  invalid_schema: 'Dữ liệu không đúng cấu trúc',
  invalid_hanzi: 'Chữ Hán không hợp lệ',
  invalid_pinyin: 'Pinyin không hợp lệ',
  query_mismatch: 'Không khớp truy vấn gốc',
  headword_mismatch: 'Từ đầu mục không khớp',
  reverse_lookup_mismatch: 'Đối chiếu ngược không khớp',
  pinyin_alignment_mismatch: 'Pinyin không khớp chữ Hán',
  example_target_missing: 'Ví dụ không chứa từ mục tiêu',
  example_meaning_mismatch: 'Nghĩa trong ví dụ không khớp',
  duplicate_examples: 'Ví dụ bị trùng',
  low_confidence: 'Độ tin cậy thấp',
  trusted_evidence_missing: 'Thiếu dữ liệu chính thức để đối chiếu',
  examples_missing: 'Chưa có ví dụ minh họa',
  requires_review: 'Cần quản trị viên kiểm tra',
})

const authStore = useAuthStore()
const adminCmsStore = useAdminCmsStore()
const toast = useToast()

const drafts = ref([])
const draftForms = ref({})
const savedDraftForms = ref({})
const savedAtByDraftId = ref({})

const processingDraftId = ref('')
const selectedDraftId = ref('')
const searchValue = ref('')
const workflowFilter = ref('processing')
const confidenceFilter = ref('')
const topicFilter = ref('')
const sortValue = ref('newest')

const isLoading = ref(false)
const errorMessage = ref('')
const activeModal = ref('')
const rejectionReasonCode = ref('')
const rejectionNote = ref('')
const pendingNavigation = ref(null)
const isActionMenuOpen = ref(false)

const selectedDraft = computed(() => {
  return drafts.value.find((draft) => draft.id === selectedDraftId.value) || null
})

const selectedDraftForm = computed(() => {
  const draftId = selectedDraft.value?.id
  return draftId ? draftForms.value[draftId] || null : null
})

/**
 * FIX P0 - publish target isolation:
 * Admin CMS vẫn tải đủ draft/archived để hiển thị lịch sử và nhãn cũ, nhưng
 * selector xuất bản chỉ nhận Topic/Lesson đang published.
 */
const publishedTopics = computed(() => (
  filterPublishedTopics(adminCmsStore.topics)
))

const publishedLessons = computed(() => (
  filterPublishedLessons(adminCmsStore.lessons)
))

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

  for (const lesson of publishedLessons.value) {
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

const activeDrafts = computed(() => {
  return drafts.value.filter(isActiveDraft)
})

const draftValidationByDraftId = computed(() => {
  const validationMap = new Map()

  for (const draft of activeDrafts.value) {
    validationMap.set(
      draft.id,
      validateDraftForMode(draft, 'draft'),
    )
  }

  return validationMap
})

const publishValidationByDraftId = computed(() => {
  const validationMap = new Map()

  for (const draft of activeDrafts.value) {
    validationMap.set(
      draft.id,
      validateDraftForMode(draft, 'publish'),
    )
  }

  return validationMap
})

const workflowCounts = computed(() => {
  const counts = {
    processing: activeDrafts.value.length,
    needs_review: 0,
    needs_edit: 0,
    ready: 0,
  }

  for (const draft of activeDrafts.value) {
    const status = draftWorkflowStatus(draft)
    counts[status] += 1
  }

  return counts
})

const rows = computed(() => {
  const query = normalizeSearchText(searchValue.value)
  const selectedTopic = cleanString(topicFilter.value)
  const selectedConfidence = cleanString(confidenceFilter.value)

  const filteredRows = activeDrafts.value.filter((draft) => {
    const form = draftForms.value[draft.id]
    const workflowStatus = draftWorkflowStatus(draft)

    if (
      workflowFilter.value !== 'processing'
      && workflowStatus !== workflowFilter.value
    ) {
      return false
    }

    if (
      selectedConfidence
      && cleanString(draft.confidence) !== selectedConfidence
    ) {
      return false
    }

    const effectiveTopicId = cleanString(
      form?.suggestedTopicId || draft.suggestedTopicId,
    ) || DEFAULT_TOPIC_ID

    if (selectedTopic && effectiveTopicId !== selectedTopic) {
      return false
    }

    if (!query) {
      return true
    }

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
      topicLabel(effectiveTopicId),
      lessonLabel(form?.lessonId || draft.suggestedLessonId),
      workflowStatusLabel(workflowStatus),
    ]
      .map(cleanString)
      .filter(Boolean)
      .join(' ')

    return normalizeSearchText(searchableText).includes(query)
  })

  return [...filteredRows].sort(compareDraftRows)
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

const selectedApproveIssues = computed(() => {
  return selectedDraft.value
    ? approvalIssues(selectedDraft.value)
    : []
})

const selectedApproveDisabledReason = computed(() => {
  return selectedApproveIssues.value[0] || ''
})

const selectedDraftIsDirty = computed(() => {
  const draftId = selectedDraft.value?.id
  if (!draftId) return false

  return serializeDraftForm(draftForms.value[draftId])
    !== serializeDraftForm(savedDraftForms.value[draftId])
})

const selectedSavedAtLabel = computed(() => {
  const draftId = selectedDraft.value?.id
  const value = draftId ? savedAtByDraftId.value[draftId] : null
  return value ? formatClock(value) : ''
})

const selectedValidation = computed(() => {
  return selectedDraft.value
    ? effectiveValidation(selectedDraft.value)
    : null
})

const selectedValidationIssueCount = computed(() => {
  return selectedValidation.value?.reasonCodes?.length || 0
})

const selectedValidationHasBlockingError = computed(() => {
  return Boolean(
    selectedDraft.value
    && draftValidationInvalid(selectedDraft.value),
  )
})

const selectedRowIndex = computed(() => {
  if (!selectedDraftId.value) return -1
  return rows.value.findIndex((draft) => draft.id === selectedDraftId.value)
})

const hasPreviousDraft = computed(() => selectedRowIndex.value > 0)
const hasNextDraft = computed(() => {
  return selectedRowIndex.value >= 0
    && selectedRowIndex.value < rows.value.length - 1
})

watch(
  [searchValue, workflowFilter, confidenceFilter, topicFilter, sortValue],
  () => {
    resetPage()
  },
)

watch(
  [rows, pageCount],
  ([, totalPages]) => {
    if (totalPages > 0 && currentPage.value > totalPages) {
      setPage(totalPages)
    }
  },
)

watch(selectedDraftId, (draftId) => {
  isActionMenuOpen.value = false
  setDocumentDrawerState(Boolean(draftId))
})

async function loadDrafts() {
  isLoading.value = true
  errorMessage.value = ''

  try {
    const [pendingDrafts] = await Promise.all([
      listPendingDrafts({ pageSize: 50 }),
      adminCmsStore.fetchTopics({ includeArchived: true }),
      adminCmsStore.fetchLessons({ includeArchived: true }),
    ])

    drafts.value = Array.isArray(pendingDrafts)
      ? pendingDrafts
      : []

    hydrateDraftForms(drafts.value)

    if (
      selectedDraftId.value
      && !drafts.value.some((draft) => draft.id === selectedDraftId.value)
    ) {
      selectedDraftId.value = ''
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(
      error,
      'Không thể tải danh sách bản nháp AI.',
    )

    toast.error('Không thể tải dữ liệu', errorMessage.value)
  } finally {
    isLoading.value = false
  }
}

function hydrateDraftForms(items) {
  const forms = {}
  const baselines = {}

  for (const draft of items) {
    const form = createDraftForm(draft)
    forms[draft.id] = form
    baselines[draft.id] = cloneDraftForm(form)
  }

  draftForms.value = forms
  savedDraftForms.value = baselines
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

function cloneDraftForm(form) {
  return JSON.parse(JSON.stringify(form || createDraftForm(null)))
}

function serializeDraftForm(form) {
  if (!form) return ''

  return JSON.stringify({
    hanzi: cleanString(form.hanzi),
    pinyin: cleanString(form.pinyin),
    meaningVi: cleanString(form.meaningVi),
    wordType: cleanString(form.wordType) || 'other',
    suggestedTopicId:
      cleanString(form.suggestedTopicId) || DEFAULT_TOPIC_ID,
    lessonId: cleanString(form.lessonId),
    examples: (Array.isArray(form.examples) ? form.examples : [])
      .slice(0, MAX_EXAMPLES)
      .map((example) => ({
        zh: cleanString(example?.zh),
        pinyin: cleanString(example?.pinyin),
        vi: cleanString(example?.vi),
      })),
  })
}

function normalizeDraftExamplesForForm(examples) {
  if (!Array.isArray(examples)) return []

  return examples
    .slice(0, MAX_EXAMPLES)
    .map((example) => ({
      zh: cleanString(example?.zh || example?.hanzi),
      pinyin: cleanString(example?.pinyin),
      vi: cleanString(example?.vi || example?.meaningVi),
    }))
}

function cleanString(value) {
  return String(value ?? '').trim()
}

function isActiveDraft(draft) {
  return ACTIVE_DRAFT_REVIEW_STATUSES.has(cleanString(draft?.reviewStatus))
}

function normalizeSearchText(value) {
  return cleanString(value).toLocaleLowerCase('vi-VN')
}

function getErrorOperation(error) {
  return cleanString(
    error?.operation
      || error?.draftContext?.operation
      || error?.context?.operation
      || error?.cause?.operation,
  )
}

function getErrorCode(error) {
  return cleanString(error?.code || error?.cause?.code)
}

function getErrorMessage(error, fallbackMessage) {
  const message = cleanString(error?.message) || fallbackMessage

  // Production chỉ hiển thị thông báo an toàn cho người dùng.
  // Development bổ sung operation/code để định vị chính xác bước Firestore lỗi.
  if (!IS_DEVELOPMENT) return message

  const diagnostics = []
  const operation = getErrorOperation(error)
  const code = getErrorCode(error)

  if (operation) diagnostics.push(`operation=${operation}`)
  if (code && !message.toLowerCase().includes(code.toLowerCase())) {
    diagnostics.push(`code=${code}`)
  }

  return diagnostics.length
    ? `${message} [${diagnostics.join(' · ')}]`
    : message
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

function compareDraftRows(firstDraft, secondDraft) {
  const firstDate = draftDateMs(firstDraft)
  const secondDate = draftDateMs(secondDraft)

  if (sortValue.value === 'oldest') {
    return firstDate - secondDate
  }

  if (sortValue.value === 'low_confidence') {
    const confidenceOrder = { low: 0, medium: 1, high: 2 }
    const confidenceDifference =
      (confidenceOrder[firstDraft.confidence] ?? 3)
      - (confidenceOrder[secondDraft.confidence] ?? 3)

    return confidenceDifference || (secondDate - firstDate)
  }

  if (sortValue.value === 'priority') {
    const statusOrder = {
      needs_edit: 0,
      needs_review: 1,
      ready: 2,
    }

    const statusDifference =
      statusOrder[draftWorkflowStatus(firstDraft)]
      - statusOrder[draftWorkflowStatus(secondDraft)]

    if (statusDifference) return statusDifference

    const confidenceOrder = { low: 0, medium: 1, high: 2 }
    const confidenceDifference =
      (confidenceOrder[firstDraft.confidence] ?? 3)
      - (confidenceOrder[secondDraft.confidence] ?? 3)

    return confidenceDifference || (secondDate - firstDate)
  }

  return secondDate - firstDate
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

    return `Hanyu Panda · ${providerLabel}`
  }

  if (draft?.createdBy === 'manual_seed') {
    return 'Dữ liệu khởi tạo thủ công'
  }

  return cleanString(draft?.createdBy) || 'Không xác định được nguồn'
}

function topicLabel(topicId) {
  const normalizedTopicId = cleanString(topicId)

  if (!normalizedTopicId) return EMPTY_VALUE
  if (normalizedTopicId === DEFAULT_TOPIC_ID) {
    return 'Khác / chưa phân loại'
  }

  const topic = topicByIdMap.value.get(normalizedTopicId)

  return cleanString(topic?.titleVi || topic?.title) || normalizedTopicId
}

function lessonById(lessonId) {
  return lessonByIdMap.value.get(cleanString(lessonId)) || null
}

function lessonLabel(lessonId) {
  const normalizedLessonId = cleanString(lessonId)
  if (!normalizedLessonId) return 'Chưa chọn bài học'

  const lesson = lessonById(normalizedLessonId)
  return cleanString(lesson?.titleVi || lesson?.title) || normalizedLessonId
}

function selectableLessonsForDraft(draft) {
  const form = draftForms.value[draft.id]
  const topicId = cleanString(form?.suggestedTopicId)

  if (!topicId || topicId === DEFAULT_TOPIC_ID) return []

  return lessonsByTopic.value.get(topicId) || []
}

function draftValidationOverrides(draft) {
  const form = draftForms.value[draft?.id]
  if (!form) return {}

  return {
    ...form,
    suggestedLessonId: form.lessonId,
    examples: draftExamplesForWrite(form.examples, {
      includeIncomplete: true,
    }),
  }
}

function validateDraftForMode(draft, validationMode) {
  return getEffectiveDraftValidation(
    draft,
    draftValidationOverrides(draft),
    { validationMode },
  )
}

function getDraftWorkflowValidation(draft) {
  return draftValidationByDraftId.value.get(draft?.id)
    || validateDraftForMode(draft, 'draft')
}

function getPublishValidation(draft) {
  return publishValidationByDraftId.value.get(draft?.id)
    || validateDraftForMode(draft, 'publish')
}

function effectiveValidation(draft) {
  return getDraftWorkflowValidation(draft)
}

function draftValidationInvalid(draft) {
  return hasDraftValidationErrors(getDraftWorkflowValidation(draft))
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

  if (!validation.schemaValid) return 'Không hợp lệ'
  if (
    validation.semanticReviewRequired
    || validation.status === 'requires_review'
  ) {
    return 'Cần xác minh nghĩa'
  }
  if (!validation.autoChecksPassed || !validation.accepted) {
    return 'Có dấu hiệu sai lệch'
  }

  return 'Đạt kiểm tra tự động'
}

function workflowStatusLabel(status) {
  switch (status) {
    case 'ready':
      return 'Sẵn sàng xuất bản'
    case 'needs_edit':
      return 'Cần chỉnh sửa'
    default:
      return 'Cần kiểm duyệt'
  }
}

function workflowStatusClass(status) {
  return `is-${status}`
}

function draftWorkflowResolution(draft) {
  const form = draftForms.value[draft.id]
  const lessonId = cleanString(form?.lessonId)
  const targetLesson = lessonId ? lessonById(lessonId) : null

  return resolvePandaDraftWorkflowState({
    form,
    compatibilityIssue: getDraftCompatibilityIssue(draft),
    draftValidation: getDraftWorkflowValidation(draft),
    publishValidation: getPublishValidation(draft),
    duplicateBlocked: Boolean(
      duplicateWarning(draft)
      && !draft.duplicateResolved,
    ),
    lessonSelected: Boolean(lessonId),
    lessonExists: Boolean(targetLesson),
    lessonPublished: getLessonLifecycleStatus(targetLesson) === 'published',
    validationReasonLabel: reasonLabel,
  })
}

function draftWorkflowStatus(draft) {
  return draftWorkflowResolution(draft).status
}

function reasonLabel(reason) {
  return VALIDATION_REASON_LABELS[reason] || reason
}

function compatibilityLabel(draft) {
  const issue = getDraftCompatibilityIssue(draft)
  if (!issue) return ''

  return `Bản nháp cũ hoặc metadata không tương thích (${issue}). Không thể duyệt tự động.`
}

function approvalIssues(draft) {
  if (!draft?.id) {
    return ['Không tìm thấy bản nháp hợp lệ để xuất bản.']
  }

  const form = draftForms.value[draft.id]
  const issues = []

  if (!form) return ['Không tìm thấy dữ liệu chỉnh sửa của bản nháp này.']
  if (!cleanString(authStore.user?.uid)) {
    issues.push('Không xác định được tài khoản quản trị viên.')
  }

  if (!ACTIVE_DRAFT_REVIEW_STATUSES.has(cleanString(draft.reviewStatus))) {
    issues.push('Bản nháp không còn ở trạng thái có thể kiểm duyệt.')
  }

  const selectedTopicId = cleanString(form.suggestedTopicId)
  const selectedTopic = topicByIdMap.value.get(selectedTopicId) || null

  if (!selectedTopicId || selectedTopicId === DEFAULT_TOPIC_ID) {
    issues.push('Chưa chọn chủ đề đã xuất bản.')
  } else if (!selectedTopic) {
    issues.push('Chủ đề đã chọn không còn tồn tại.')
  } else if (!isPublishedTopic(selectedTopic)) {
    issues.push('Chủ đề đích phải ở trạng thái Đã xuất bản.')
  }

  issues.push(...draftWorkflowResolution(draft).approvalIssues)

  if (
    serializeDraftForm(form)
    !== serializeDraftForm(savedDraftForms.value[draft.id])
  ) {
    issues.push('Cần lưu chỉnh sửa trước khi duyệt và xuất bản.')
  }

  if (processingDraftId.value === draft.id) {
    issues.push('Một thao tác khác đang xử lý bản nháp này.')
  }

  return [...new Set(issues)]
}

function formIsValidForApprove(draft) {
  return !approvalIssues(draft).length
}

function draftExamplesForWrite(formExamples = [], {
  includeIncomplete = false,
} = {}) {
  const normalizedExamples = formExamples
    .slice(0, MAX_EXAMPLES)
    .map((example) => ({
      zh: cleanString(example.zh),
      pinyin: cleanString(example.pinyin),
      vi: cleanString(example.vi),
    }))

  if (includeIncomplete) return normalizedExamples

  return normalizedExamples.filter(
    (example) => example.zh && example.pinyin && example.vi,
  )
}

function vocabularyExamplesForWrite(formExamples = []) {
  return draftExamplesForWrite(formExamples).map((example) => ({
    hanzi: example.zh,
    pinyin: example.pinyin,
    meaningVi: example.vi,
  }))
}

function buildDraftEditPayload(draft) {
  const form = draftForms.value[draft.id]

  return {
    hanzi: cleanString(form.hanzi),
    pinyin: cleanString(form.pinyin),
    meaningVi: cleanString(form.meaningVi),
    wordType: cleanString(form.wordType) || 'other',
    partOfSpeech: cleanString(form.wordType) || 'other',
    suggestedTopicId:
      cleanString(form.suggestedTopicId) || DEFAULT_TOPIC_ID,
    suggestedLessonId: cleanString(form.lessonId) || null,
    examples: draftExamplesForWrite(form.examples, {
      includeIncomplete: true,
    }),
    confidence: cleanString(draft.confidence) || 'medium',
  }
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
    ...buildDraftEditPayload(draft),
    examples: draftExamplesForWrite(form.examples),
    publishedLessonId: lessonId,
    targetLessonId: lessonId,
  }
}

function updateDraftInList(draftId, changes) {
  drafts.value = drafts.value.map((draft) => {
    if (draft.id !== draftId) return draft

    return {
      ...draft,
      ...changes,
    }
  })
}

function removeDraftFromList(draftId) {
  drafts.value = drafts.value.filter((draft) => draft.id !== draftId)

  const nextDraftForms = { ...draftForms.value }
  const nextSavedDraftForms = { ...savedDraftForms.value }
  const nextSavedAtByDraftId = { ...savedAtByDraftId.value }

  delete nextDraftForms[draftId]
  delete nextSavedDraftForms[draftId]
  delete nextSavedAtByDraftId[draftId]

  draftForms.value = nextDraftForms
  savedDraftForms.value = nextSavedDraftForms
  savedAtByDraftId.value = nextSavedAtByDraftId

  if (selectedDraftId.value === draftId) {
    selectedDraftId.value = ''
  }
}

function handleTopicChange(draft) {
  const form = draftForms.value[draft.id]
  if (!form) return

  const selectedLesson = lessonById(form.lessonId)

  if (
    selectedLesson
    && (
      cleanString(selectedLesson.topicId)
        !== cleanString(form.suggestedTopicId)
      || getLessonLifecycleStatus(selectedLesson) !== 'published'
    )
  ) {
    form.lessonId = ''
  }
}

function addExample() {
  if (!selectedDraftForm.value) return
  if (selectedDraftForm.value.examples.length >= MAX_EXAMPLES) return

  selectedDraftForm.value.examples.push({
    zh: '',
    pinyin: '',
    vi: '',
  })
}

function removeExample(index) {
  if (!selectedDraftForm.value) return
  selectedDraftForm.value.examples.splice(index, 1)
}

function restoreSelectedDraftForm() {
  const draftId = selectedDraft.value?.id
  const baseline = draftId ? savedDraftForms.value[draftId] : null
  if (!draftId || !baseline) return

  draftForms.value = {
    ...draftForms.value,
    [draftId]: cloneDraftForm(baseline),
  }
}

function openDraft(draft) {
  selectedDraftId.value = cleanString(draft?.id)
}

function requestOpenDraft(draft) {
  const draftId = cleanString(draft?.id)
  if (!draftId || draftId === selectedDraftId.value) return

  if (selectedDraftIsDirty.value) {
    pendingNavigation.value = {
      type: 'draft',
      draftId,
    }
    activeModal.value = 'unsaved'
    return
  }

  openDraft(draft)
}

function requestCloseDrawer() {
  if (selectedDraftIsDirty.value) {
    pendingNavigation.value = { type: 'close' }
    activeModal.value = 'unsaved'
    return
  }

  selectedDraftId.value = ''
}

function requestAdjacentDraft(direction) {
  const nextIndex = selectedRowIndex.value + direction
  const targetDraft = rows.value[nextIndex]
  if (targetDraft) requestOpenDraft(targetDraft)
}

function completePendingNavigation() {
  const navigation = pendingNavigation.value
  pendingNavigation.value = null
  activeModal.value = ''

  if (!navigation) return

  if (navigation.type === 'draft') {
    const targetDraft = drafts.value.find(
      (draft) => draft.id === navigation.draftId,
    )
    if (targetDraft) openDraft(targetDraft)
    return
  }

  selectedDraftId.value = ''
}

async function handleUnsavedDecision(decision) {
  if (decision === 'continue') {
    activeModal.value = ''
    pendingNavigation.value = null
    return
  }

  if (decision === 'discard') {
    restoreSelectedDraftForm()
    completePendingNavigation()
    return
  }

  const saved = await handleSaveDraft({ silent: true })
  if (saved) completePendingNavigation()
}

async function handleSaveDraft({ silent = false } = {}) {
  const draft = selectedDraft.value
  if (!draft || !selectedDraftIsDirty.value) return true

  processingDraftId.value = draft.id

  try {
    const changes = buildDraftEditPayload(draft)
    const savedDraft = await saveVocabularyDraftEdits(draft.id, {
      actorUid: authStore.user?.uid,
      changes,
    })

    updateDraftInList(draft.id, {
      ...changes,
      ...(savedDraft || {}),
    })

    const nextForm = createDraftForm({
      ...draft,
      ...changes,
      ...(savedDraft || {}),
    })

    draftForms.value = {
      ...draftForms.value,
      [draft.id]: nextForm,
    }

    savedDraftForms.value = {
      ...savedDraftForms.value,
      [draft.id]: cloneDraftForm(nextForm),
    }

    savedAtByDraftId.value = {
      ...savedAtByDraftId.value,
      [draft.id]: new Date(),
    }

    if (!silent) {
      toast.success(
        'Đã lưu chỉnh sửa',
        `${changes.hanzi || EMPTY_VALUE} — ${changes.meaningVi || EMPTY_VALUE}`,
      )
    }

    return true
  } catch (error) {
    toast.error(
      'Không thể lưu chỉnh sửa',
      getErrorMessage(error, 'Đã xảy ra lỗi khi lưu bản nháp.'),
    )
    return false
  } finally {
    processingDraftId.value = ''
  }
}

function openRejectModal() {
  rejectionReasonCode.value = ''
  rejectionNote.value = ''
  activeModal.value = 'reject'
}

function openPublishModal() {
  if (!selectedDraft.value) return

  const issues = approvalIssues(selectedDraft.value)
  if (issues.length) {
    toast.warning('Chưa thể xuất bản', issues[0])
    return
  }

  activeModal.value = 'publish'
}

function openArchiveModal() {
  activeModal.value = 'archive'
  isActionMenuOpen.value = false
}

function openDeleteModal() {
  activeModal.value = 'delete'
  isActionMenuOpen.value = false
}

function closeModal() {
  activeModal.value = ''
  pendingNavigation.value = null
}

async function handleApprove() {
  const draft = selectedDraft.value
  if (!draft) return

  const validationMessage = approvalIssues(draft)[0]
  if (validationMessage) {
    toast.warning('Chưa thể duyệt', validationMessage)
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

    activeModal.value = ''
    removeDraftFromList(draft.id)

    toast.success(
      'Đã duyệt và xuất bản',
      `${vocabularyPayload.hanzi} — ${vocabularyPayload.meaningVi}`,
    )
  } catch (error) {
    toast.error(
      'Không thể duyệt và xuất bản',
      getErrorMessage(error, 'Đã xảy ra lỗi khi duyệt bản nháp.'),
    )
  } finally {
    processingDraftId.value = ''
  }
}

function buildRejectionReason() {
  const option = REJECTION_REASON_OPTIONS.find(
    (item) => item.value === rejectionReasonCode.value,
  )
  const label = option?.label || ''
  const note = cleanString(rejectionNote.value)

  return [label, note].filter(Boolean).join(': ').slice(0, 160)
}

async function handleReject() {
  const draft = selectedDraft.value
  if (!draft) return

  const reason = buildRejectionReason()
  if (!rejectionReasonCode.value) {
    toast.warning('Cần lý do từ chối', 'Chọn một lý do trước khi xác nhận.')
    return
  }

  if (rejectionReasonCode.value === 'other' && rejectionNote.value.trim().length < 5) {
    toast.warning(
      'Cần ghi chú cụ thể',
      'Lý do “Khác” cần ghi chú tối thiểu 5 ký tự.',
    )
    return
  }

  processingDraftId.value = draft.id

  try {
    await rejectDraft(draft.id, {
      actorUid: authStore.user?.uid,
      reason,
    })

    activeModal.value = ''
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
      getErrorMessage(error, 'Đã xảy ra lỗi khi từ chối bản nháp.'),
    )
  } finally {
    processingDraftId.value = ''
  }
}

async function handleArchive() {
  const draft = selectedDraft.value
  if (!draft) return

  processingDraftId.value = draft.id

  try {
    await archiveVocabularyDraft(draft.id, {
      actorUid: authStore.user?.uid,
      reason: 'admin_archived',
    })

    activeModal.value = ''
    removeDraftFromList(draft.id)
    toast.success('Đã lưu trữ bản nháp', cleanString(draft.hanzi) || draft.id)
  } catch (error) {
    toast.error(
      'Không thể lưu trữ bản nháp',
      getErrorMessage(error, 'Đã xảy ra lỗi khi lưu trữ bản nháp.'),
    )
  } finally {
    processingDraftId.value = ''
  }
}

async function handleDelete() {
  const draft = selectedDraft.value
  if (!draft) return

  if (draft.reviewStatus === 'approved' || draft.publishedVocabularyId) {
    toast.warning(
      'Không thể xóa',
      'Bản nháp đã xuất bản không được phép xóa.',
    )
    return
  }

  processingDraftId.value = draft.id

  try {
    await deleteVocabularyDraft(draft.id, {
      actorUid: authStore.user?.uid,
    })

    activeModal.value = ''
    removeDraftFromList(draft.id)
    toast.success('Đã xóa bản nháp', cleanString(draft.hanzi) || draft.id)
  } catch (error) {
    toast.error(
      'Không thể xóa bản nháp',
      getErrorMessage(error, 'Đã xảy ra lỗi khi xóa bản nháp.'),
    )
  } finally {
    processingDraftId.value = ''
  }
}

function draftTimestamp(draft) {
  return draft?.updatedAt || draft?.createdAt || null
}

function timestampToDate(value) {
  if (!value) return null
  if (value instanceof Date) return value
  if (typeof value?.toDate === 'function') return value.toDate()
  if (Number.isFinite(value?.seconds)) return new Date(value.seconds * 1000)
  if (Number.isFinite(value?._seconds)) return new Date(value._seconds * 1000)

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function draftDateMs(draft) {
  return timestampToDate(draftTimestamp(draft))?.getTime() || 0
}

function formatDateTime(value) {
  const date = timestampToDate(value)
  if (!date) return EMPTY_VALUE

  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatClock(value) {
  const date = timestampToDate(value)
  if (!date) return ''

  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function setDocumentDrawerState(isOpen) {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('admin-ai-drawer-open', isOpen)
}

function handleGlobalKeydown(event) {
  if (event.key !== 'Escape') return

  if (activeModal.value) {
    if (activeModal.value !== 'unsaved') closeModal()
    return
  }

  if (selectedDraftId.value) requestCloseDrawer()
}

onMounted(() => {
  loadDrafts()
  globalThis.addEventListener?.('keydown', handleGlobalKeydown)
})

onBeforeUnmount(() => {
  setDocumentDrawerState(false)
  globalThis.removeEventListener?.('keydown', handleGlobalKeydown)
})
</script>

<template>
  <section
    class="admin-page admin-ai-drafts-review"
    data-testid="admin-drafts-view"
  >
    <AdminPageHeader
      title="Duyệt bản nháp AI"
      description="Kiểm tra, chỉnh sửa và xuất bản từ vựng do Hanyu Panda đề xuất."
    >
      <AppButton
        type="button"
        variant="secondary"
        size="md"
        :disabled="isLoading"
        @click="loadDrafts"
      >
        {{ isLoading ? 'Đang tải…' : 'Làm mới' }}
      </AppButton>
    </AdminPageHeader>

    <section class="admin-ai-drafts-review__controls" aria-label="Bộ lọc bản nháp">
      <div class="admin-ai-drafts-review__tabs" role="tablist" aria-label="Trạng thái xử lý">
        <button
          v-for="filter in WORKFLOW_FILTERS"
          :key="filter.value"
          type="button"
          role="tab"
          :aria-selected="workflowFilter === filter.value"
          :class="{ 'is-active': workflowFilter === filter.value }"
          @click="workflowFilter = filter.value"
        >
          <span>{{ filter.label }}</span>
          <strong>{{ workflowCounts[filter.value] }}</strong>
        </button>
      </div>

      <div class="admin-ai-drafts-review__filter-bar">
        <AdminToolbar
          v-model:search-value="searchValue"
          search-label="Tìm trong danh sách bản nháp"
          search-placeholder="Tìm chữ Hán, pinyin, nghĩa hoặc truy vấn…"
        />

        <label class="admin-ai-drafts-review__filter-field">
          <span>Mức độ tin cậy</span>
          <select v-model="confidenceFilter">
            <option
              v-for="option in CONFIDENCE_OPTIONS"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </option>
          </select>
        </label>

        <label class="admin-ai-drafts-review__filter-field">
          <span>Chủ đề</span>
          <select v-model="topicFilter">
            <option value="">Tất cả chủ đề</option>
            <option :value="DEFAULT_TOPIC_ID">Khác / chưa phân loại</option>
            <option
              v-for="topic in publishedTopics"
              :key="topic.id"
              :value="topic.id"
            >
              {{ topic.titleVi || topic.title || topic.id }}
            </option>
          </select>
        </label>

        <label class="admin-ai-drafts-review__filter-field">
          <span>Sắp xếp</span>
          <select v-model="sortValue">
            <option
              v-for="option in SORT_OPTIONS"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </option>
          </select>
        </label>
      </div>
    </section>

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
      Không có bản nháp phù hợp với bộ lọc hiện tại.
    </p>

    <section
      v-else
      class="admin-panel admin-ai-drafts-review__table-panel"
      aria-label="Danh sách bản nháp AI"
    >
      <header class="admin-ai-drafts-review__table-header">
        <div>
          <h2>Danh sách bản nháp</h2>
          <p>Chọn một dòng để mở panel kiểm duyệt ở bên phải.</p>
        </div>
        <strong>{{ totalItems }} bản nháp</strong>
      </header>

      <div class="admin-ai-drafts-review__table-scroll">
        <table class="admin-ai-drafts-review__table">
          <thead>
            <tr>
              <th scope="col">Từ đề xuất</th>
              <th scope="col">Truy vấn gốc</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Tin cậy</th>
              <th scope="col">Vị trí xuất bản</th>
              <th scope="col">Cập nhật</th>
              <th scope="col"><span class="sr-only">Thao tác</span></th>
            </tr>
          </thead>

          <tbody>
            <tr
              v-for="draft in paginatedItems"
              :key="draft.id"
              data-testid="draft-row"
              tabindex="0"
              :class="{
                'is-selected': selectedDraftId === draft.id,
              }"
              @click="requestOpenDraft(draft)"
              @keydown.enter.prevent="requestOpenDraft(draft)"
              @keydown.space.prevent="requestOpenDraft(draft)"
            >
              <td data-label="Từ đề xuất">
                <div class="admin-ai-drafts-review__word-cell">
                  <strong>{{ draftForms[draft.id]?.hanzi || draft.hanzi || EMPTY_VALUE }}</strong>
                  <span>
                    {{ draftForms[draft.id]?.pinyin || draft.pinyin || EMPTY_VALUE }}
                    ·
                    {{ draftForms[draft.id]?.meaningVi || draft.meaningVi || EMPTY_VALUE }}
                  </span>
                </div>
              </td>

              <td data-label="Truy vấn gốc">
                <span class="admin-ai-drafts-review__cell-text">
                  {{ draft.query || EMPTY_VALUE }}
                </span>
              </td>

              <td data-label="Trạng thái">
                <span
                  class="admin-ai-drafts-review__status-badge"
                  :class="workflowStatusClass(draftWorkflowStatus(draft))"
                >
                  {{ workflowStatusLabel(draftWorkflowStatus(draft)) }}
                </span>
              </td>

              <td data-label="Tin cậy">
                <span
                  class="admin-confidence-label"
                  :class="confidenceClass(draft.confidence)"
                >
                  {{ confidenceLabel(draft.confidence) }}
                </span>
              </td>

              <td data-label="Vị trí xuất bản">
                <div class="admin-ai-drafts-review__destination-cell">
                  <strong>
                    {{ topicLabel(draftForms[draft.id]?.suggestedTopicId || draft.suggestedTopicId) }}
                  </strong>
                  <span>
                    {{ lessonLabel(draftForms[draft.id]?.lessonId || draft.suggestedLessonId) }}
                  </span>
                </div>
              </td>

              <td data-label="Cập nhật">
                <time :datetime="timestampToDate(draftTimestamp(draft))?.toISOString()">
                  {{ formatDateTime(draftTimestamp(draft)) }}
                </time>
              </td>

              <td class="admin-ai-drafts-review__open-cell">
                <button
                  type="button"
                  aria-label="Mở chỉnh sửa bản nháp"
                  @click.stop="requestOpenDraft(draft)"
                >
                  Mở
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <AdminPagination
        :current-page="currentPage"
        :page-count="pageCount"
        :total-items="totalItems"
        :page-size="pageSize"
        @page="setPage"
      />
    </section>

    <Teleport to="body">
      <div
        v-if="selectedDraft"
        class="admin-ai-drafts-drawer-shell"
        data-testid="draft-detail"
      >
        <button
          type="button"
          class="admin-ai-drafts-drawer-shell__backdrop"
          aria-label="Đóng panel chỉnh sửa"
          @click="requestCloseDrawer"
        />

        <aside
          class="admin-ai-drafts-drawer"
          aria-label="Chỉnh sửa bản nháp AI"
          aria-modal="true"
          role="dialog"
        >
          <header class="admin-ai-drafts-drawer__header">
            <div class="admin-ai-drafts-drawer__heading-row">
              <div>
                <p class="admin-ai-drafts-drawer__eyebrow">Chỉnh sửa bản nháp</p>
                <h2>{{ selectedDraftForm?.hanzi || selectedDraft.hanzi || EMPTY_VALUE }}</h2>
                <p>
                  {{ selectedDraftForm?.pinyin || selectedDraft.pinyin || EMPTY_VALUE }}
                  ·
                  {{ selectedDraftForm?.meaningVi || selectedDraft.meaningVi || EMPTY_VALUE }}
                </p>
              </div>

              <button
                type="button"
                class="admin-ai-drafts-drawer__close"
                aria-label="Đóng panel"
                @click="requestCloseDrawer"
              >
                ×
              </button>
            </div>

            <div class="admin-ai-drafts-drawer__header-meta">
              <span
                class="admin-ai-drafts-review__status-badge"
                :class="workflowStatusClass(draftWorkflowStatus(selectedDraft))"
              >
                {{ workflowStatusLabel(draftWorkflowStatus(selectedDraft)) }}
              </span>

              <span
                class="admin-confidence-label"
                :class="confidenceClass(selectedDraft.confidence)"
              >
                Tin cậy {{ confidenceLabel(selectedDraft.confidence).toLocaleLowerCase('vi-VN') }}
              </span>

              <span>
                {{ draftSourceLabel(selectedDraft) }} ·
                {{ formatDateTime(draftTimestamp(selectedDraft)) }}
              </span>
            </div>

            <div class="admin-ai-drafts-drawer__navigation">
              <button
                type="button"
                :disabled="!hasPreviousDraft"
                @click="requestAdjacentDraft(-1)"
              >
                ‹ Bản trước
              </button>
              <button
                type="button"
                :disabled="!hasNextDraft"
                @click="requestAdjacentDraft(1)"
              >
                Bản tiếp ›
              </button>
            </div>
          </header>

          <div class="admin-ai-drafts-drawer__body">
            <section class="admin-ai-drafts-drawer__summary-card">
              <div>
                <span>Truy vấn gốc</span>
                <strong>{{ selectedDraft.query || EMPTY_VALUE }}</strong>
              </div>
              <div>
                <span>Kết quả kiểm tra</span>
                <strong>{{ validationSummary(selectedDraft) }}</strong>
              </div>
            </section>

            <p
              v-if="compatibilityLabel(selectedDraft)"
              class="admin-action-note admin-action-note--warning"
            >
              {{ compatibilityLabel(selectedDraft) }}
            </p>

            <section class="admin-ai-drafts-drawer__section">
              <header>
                <div>
                  <span class="admin-ai-drafts-drawer__section-index">01</span>
                  <h3>Nội dung từ vựng</h3>
                </div>
                <p>Kiểm tra nội dung chính trước khi phân loại.</p>
              </header>

              <div v-if="selectedDraftForm" class="admin-form-grid admin-ai-drafts-drawer__form-grid">
                <label class="admin-field">
                  <span>Chữ Hán</span>
                  <input
                    v-model="selectedDraftForm.hanzi"
                    type="text"
                    autocomplete="off"
                    :disabled="processingDraftId === selectedDraft.id"
                  />
                </label>

                <label class="admin-field">
                  <span>Pinyin</span>
                  <input
                    v-model="selectedDraftForm.pinyin"
                    type="text"
                    autocomplete="off"
                    :disabled="processingDraftId === selectedDraft.id"
                  />
                </label>

                <label class="admin-field admin-ai-drafts-drawer__field-wide">
                  <span>Nghĩa tiếng Việt</span>
                  <input
                    v-model="selectedDraftForm.meaningVi"
                    type="text"
                    autocomplete="off"
                    :disabled="processingDraftId === selectedDraft.id"
                  />
                </label>

                <label class="admin-field admin-ai-drafts-drawer__field-wide">
                  <span>Từ loại</span>
                  <select
                    v-model="selectedDraftForm.wordType"
                    :disabled="processingDraftId === selectedDraft.id"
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
              </div>
            </section>

            <section class="admin-ai-drafts-drawer__section">
              <header>
                <div>
                  <span class="admin-ai-drafts-drawer__section-index">02</span>
                  <h3>Phân loại và xuất bản</h3>
                </div>
                <p>Bài học được lọc theo chủ đề đã chọn.</p>
              </header>

              <div v-if="selectedDraftForm" class="admin-form-grid admin-ai-drafts-drawer__form-grid">
                <label class="admin-field">
                  <span>Chủ đề</span>
                  <select
                    v-model="selectedDraftForm.suggestedTopicId"
                    :disabled="processingDraftId === selectedDraft.id"
                    @change="handleTopicChange(selectedDraft)"
                  >
                    <option :value="DEFAULT_TOPIC_ID">Khác / chưa phân loại</option>
                    <option
                      v-for="topic in publishedTopics"
                      :key="topic.id"
                      :value="topic.id"
                    >
                      {{ topic.titleVi || topic.title || topic.id }}
                    </option>
                  </select>
                </label>

                <label class="admin-field">
                  <span>Bài học đích</span>
                  <select
                    v-model="selectedDraftForm.lessonId"
                    :disabled="processingDraftId === selectedDraft.id"
                  >
                    <option value="">Chọn bài học đã xuất bản</option>
                    <option
                      v-for="lesson in selectableLessonsForDraft(selectedDraft)"
                      :key="lesson.id"
                      :value="lesson.id"
                    >
                      {{ lesson.titleVi || lesson.title || lesson.id }}
                      · Đã xuất bản
                    </option>
                  </select>
                </label>
              </div>
            </section>

            <section class="admin-ai-drafts-drawer__section">
              <header class="admin-ai-drafts-drawer__section-header-with-action">
                <div>
                  <div>
                    <span class="admin-ai-drafts-drawer__section-index">03</span>
                    <h3>Ví dụ sử dụng</h3>
                  </div>
                  <p>Chỉ lưu tối đa hai ví dụ.</p>
                </div>

                <button
                  type="button"
                  class="admin-ai-drafts-drawer__add-example"
                  :disabled="
                    !selectedDraftForm
                    || selectedDraftForm.examples.length >= MAX_EXAMPLES
                    || processingDraftId === selectedDraft.id
                  "
                  @click="addExample"
                >
                  + Thêm ví dụ
                </button>
              </header>

              <p
                v-if="selectedDraftForm && !selectedDraftForm.examples.length"
                class="admin-ai-drafts-drawer__empty-examples"
              >
                Chưa có ví dụ minh họa. Đây không phải lỗi chặn xuất bản.
              </p>

              <article
                v-for="(example, index) in selectedDraftForm?.examples || []"
                :key="`${selectedDraft.id}-example-${index}`"
                class="admin-ai-drafts-drawer__example-card"
              >
                <header>
                  <strong>Ví dụ {{ index + 1 }}</strong>
                  <button
                    type="button"
                    :disabled="processingDraftId === selectedDraft.id"
                    @click="removeExample(index)"
                  >
                    Xóa
                  </button>
                </header>

                <div class="admin-form-grid admin-ai-drafts-drawer__form-grid">
                  <label class="admin-field admin-ai-drafts-drawer__field-wide">
                    <span>Tiếng Trung</span>
                    <input
                      v-model="example.zh"
                      type="text"
                      autocomplete="off"
                      :disabled="processingDraftId === selectedDraft.id"
                    />
                  </label>

                  <label class="admin-field admin-ai-drafts-drawer__field-wide">
                    <span>Pinyin</span>
                    <input
                      v-model="example.pinyin"
                      type="text"
                      autocomplete="off"
                      :disabled="processingDraftId === selectedDraft.id"
                    />
                  </label>

                  <label class="admin-field admin-ai-drafts-drawer__field-wide">
                    <span>Nghĩa tiếng Việt</span>
                    <input
                      v-model="example.vi"
                      type="text"
                      autocomplete="off"
                      :disabled="processingDraftId === selectedDraft.id"
                    />
                  </label>
                </div>
              </article>
            </section>

            <details class="admin-ai-drafts-drawer__details">
              <summary>
                <span>
                  <strong>Chi tiết kiểm định</strong>
                  <small>
                    {{ selectedValidationIssueCount }} điểm cần kiểm tra ·
                    {{ selectedValidationHasBlockingError ? 'Có lỗi chặn' : 'Không có lỗi chặn' }}
                  </small>
                </span>
                <span>Mở rộng</span>
              </summary>

              <div class="admin-ai-drafts-drawer__details-body">
                <ul
                  v-if="selectedValidation?.reasonCodes?.length"
                  class="admin-ai-drafts-drawer__validation-list"
                >
                  <li
                    v-for="reason in selectedValidation.reasonCodes"
                    :key="reason"
                  >
                    <span aria-hidden="true">!</span>
                    <div>
                      <strong>{{ reasonLabel(reason) }}</strong>
                      <code>{{ reason }}</code>
                    </div>
                  </li>
                </ul>

                <p v-else class="admin-ai-drafts-drawer__validation-success">
                  ✓ Không có điểm cần kiểm tra thêm.
                </p>
              </div>
            </details>

            <details class="admin-ai-drafts-drawer__details admin-ai-drafts-drawer__details--technical">
              <summary>
                <span>
                  <strong>Thông tin kỹ thuật</strong>
                  <small>Chỉ dùng khi điều tra lỗi hoặc đối soát.</small>
                </span>
                <span>Mở rộng</span>
              </summary>

              <div class="admin-ai-drafts-drawer__details-body">
                <dl class="admin-ai-drafts-drawer__technical-grid">
                  <div><dt>Validator</dt><dd>v{{ selectedDraft.validatorVersion || EMPTY_VALUE }}</dd></div>
                  <div><dt>Query hash</dt><dd>{{ selectedDraft.queryHash || EMPTY_VALUE }}</dd></div>
                  <div><dt>Canonical key</dt><dd>{{ selectedDraft.canonicalKey || EMPTY_VALUE }}</dd></div>
                  <div><dt>Request ID</dt><dd>{{ selectedDraft.requestId || EMPTY_VALUE }}</dd></div>
                  <div><dt>Provider</dt><dd>{{ selectedDraft.aiProvider || EMPTY_VALUE }}</dd></div>
                  <div><dt>Model</dt><dd>{{ selectedDraft.aiModel || EMPTY_VALUE }}</dd></div>
                </dl>

                <details v-if="selectedValidation?.evidence" class="admin-ai-drafts-drawer__evidence">
                  <summary>Xem dữ liệu kiểm định</summary>
                  <pre>{{ JSON.stringify(selectedValidation.evidence, null, 2) }}</pre>
                </details>
              </div>
            </details>

            <p
              v-if="duplicateWarning(selectedDraft)"
              class="admin-action-note admin-action-note--warning"
            >
              Có khả năng trùng với từ vựng chính thức:
              {{ duplicateWarning(selectedDraft) }}.
            </p>

            <section
              v-if="selectedApproveIssues.length"
              class="admin-ai-drafts-drawer__publish-blockers"
              aria-live="polite"
            >
              <strong>Chưa thể xuất bản:</strong>
              <ul>
                <li v-for="issue in selectedApproveIssues" :key="issue">
                  {{ issue }}
                </li>
              </ul>
            </section>
          </div>

          <footer class="admin-ai-drafts-drawer__footer">
            <div class="admin-ai-drafts-drawer__save-state">
              <span
                class="admin-ai-drafts-drawer__save-dot"
                :class="{ 'is-dirty': selectedDraftIsDirty }"
              />
              <div>
                <strong v-if="processingDraftId === selectedDraft.id">Đang xử lý…</strong>
                <strong v-else-if="selectedDraftIsDirty">Chưa lưu thay đổi</strong>
                <strong v-else-if="selectedSavedAtLabel">Đã lưu lúc {{ selectedSavedAtLabel }}</strong>
                <strong v-else>Đã đồng bộ</strong>
                <span>Thay đổi chỉ được xuất bản sau khi duyệt.</span>
              </div>
            </div>

            <div class="admin-ai-drafts-drawer__actions">
              <div class="admin-ai-drafts-drawer__secondary-actions">
                <AppButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  :disabled="
                    !selectedDraftIsDirty
                    || processingDraftId === selectedDraft.id
                  "
                  @click="restoreSelectedDraftForm"
                >
                  Hoàn tác
                </AppButton>

                <AppButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  :disabled="
                    !selectedDraftIsDirty
                    || processingDraftId === selectedDraft.id
                  "
                  @click="handleSaveDraft()"
                >
                  Lưu chỉnh sửa
                </AppButton>
              </div>

              <div class="admin-ai-drafts-drawer__primary-actions">
                <div class="admin-ai-drafts-drawer__more-menu">
                  <button
                    type="button"
                    aria-label="Mở hành động phụ"
                    :aria-expanded="isActionMenuOpen"
                    @click="isActionMenuOpen = !isActionMenuOpen"
                  >
                    ⋯
                  </button>

                  <div v-if="isActionMenuOpen" class="admin-ai-drafts-drawer__more-popover">
                    <button type="button" @click="openArchiveModal">Lưu trữ</button>
                    <button
                      type="button"
                      :disabled="
                        selectedDraft.reviewStatus === 'approved'
                        || Boolean(selectedDraft.publishedVocabularyId)
                      "
                      @click="openDeleteModal"
                    >
                      Xóa bản nháp
                    </button>
                  </div>
                </div>

                <AppButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="draft-reject-button"
                  :disabled="processingDraftId === selectedDraft.id"
                  @click="openRejectModal"
                >
                  Từ chối
                </AppButton>

                <AppButton
                  type="button"
                  size="sm"
                  :title="selectedApproveDisabledReason || 'Duyệt và xuất bản từ vựng'"
                  :disabled="
                    processingDraftId === selectedDraft.id
                    || !formIsValidForApprove(selectedDraft)
                  "
                  @click="openPublishModal"
                >
                  Duyệt &amp; xuất bản
                </AppButton>
              </div>
            </div>
          </footer>
        </aside>
      </div>

      <div
        v-if="activeModal"
        class="admin-ai-drafts-modal-shell"
        role="presentation"
        @click.self="activeModal === 'unsaved' ? null : closeModal()"
      >
        <section
          v-if="activeModal === 'reject'"
          class="admin-ai-drafts-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-modal-title"
        >
          <header>
            <div>
              <p>Tác vụ kiểm duyệt</p>
              <h2 id="reject-modal-title">Từ chối bản nháp</h2>
            </div>
            <button type="button" aria-label="Đóng" @click="closeModal">×</button>
          </header>

          <div class="admin-ai-drafts-modal__body">
            <fieldset class="admin-ai-drafts-modal__reasons">
              <legend>Lý do</legend>
              <label
                v-for="option in REJECTION_REASON_OPTIONS"
                :key="option.value"
              >
                <input
                  v-model="rejectionReasonCode"
                  type="radio"
                  name="rejection-reason"
                  :value="option.value"
                />
                <span>{{ option.label }}</span>
              </label>
            </fieldset>

            <label class="admin-field">
              <span>Ghi chú</span>
              <textarea
                v-model="rejectionNote"
                data-testid="draft-reject-reason"
                rows="4"
                maxlength="120"
                placeholder="Bổ sung thông tin để dễ đối soát sau này"
              />
            </label>
          </div>

          <footer>
            <AppButton type="button" variant="secondary" size="sm" @click="closeModal">
              Hủy
            </AppButton>
            <AppButton
              type="button"
              variant="danger"
              size="sm"
              :disabled="processingDraftId === selectedDraft?.id"
              @click="handleReject"
            >
              Xác nhận từ chối
            </AppButton>
          </footer>
        </section>

        <section
          v-else-if="activeModal === 'publish'"
          class="admin-ai-drafts-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-modal-title"
        >
          <header>
            <div>
              <p>Tác vụ xuất bản</p>
              <h2 id="publish-modal-title">Duyệt và xuất bản?</h2>
            </div>
            <button type="button" aria-label="Đóng" @click="closeModal">×</button>
          </header>

          <div class="admin-ai-drafts-modal__body">
            <p>
              Từ vựng
              <strong>{{ selectedDraftForm?.hanzi || EMPTY_VALUE }}</strong>
              sẽ được ghi vào bài học
              <strong>{{ lessonLabel(selectedDraftForm?.lessonId) }}</strong>.
            </p>
          </div>

          <footer>
            <AppButton type="button" variant="secondary" size="sm" @click="closeModal">
              Hủy
            </AppButton>
            <AppButton
              type="button"
              size="sm"
              :disabled="processingDraftId === selectedDraft?.id"
              @click="handleApprove"
            >
              Xác nhận xuất bản
            </AppButton>
          </footer>
        </section>

        <section
          v-else-if="activeModal === 'archive'"
          class="admin-ai-drafts-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-modal-title"
        >
          <header>
            <div>
              <p>Hành động phụ</p>
              <h2 id="archive-modal-title">Lưu trữ bản nháp?</h2>
            </div>
            <button type="button" aria-label="Đóng" @click="closeModal">×</button>
          </header>

          <div class="admin-ai-drafts-modal__body">
            <p>Bản nháp sẽ được đưa ra khỏi hàng chờ xử lý nhưng vẫn giữ lịch sử.</p>
          </div>

          <footer>
            <AppButton type="button" variant="secondary" size="sm" @click="closeModal">
              Hủy
            </AppButton>
            <AppButton
              type="button"
              size="sm"
              :disabled="processingDraftId === selectedDraft?.id"
              @click="handleArchive"
            >
              Xác nhận lưu trữ
            </AppButton>
          </footer>
        </section>

        <section
          v-else-if="activeModal === 'delete'"
          class="admin-ai-drafts-modal admin-ai-drafts-modal--danger"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <header>
            <div>
              <p>Hành động phá hủy</p>
              <h2 id="delete-modal-title">Xóa vĩnh viễn bản nháp?</h2>
            </div>
            <button type="button" aria-label="Đóng" @click="closeModal">×</button>
          </header>

          <div class="admin-ai-drafts-modal__body">
            <p>
              Bản nháp <strong>{{ selectedDraftForm?.hanzi || EMPTY_VALUE }}</strong>
              sẽ bị xóa vĩnh viễn. Hành động này không thể hoàn tác.
            </p>
          </div>

          <footer>
            <AppButton type="button" variant="secondary" size="sm" @click="closeModal">
              Hủy
            </AppButton>
            <AppButton
              type="button"
              variant="danger"
              size="sm"
              :disabled="processingDraftId === selectedDraft?.id"
              @click="handleDelete"
            >
              Xóa bản nháp
            </AppButton>
          </footer>
        </section>

        <section
          v-else-if="activeModal === 'unsaved'"
          class="admin-ai-drafts-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-modal-title"
        >
          <header>
            <div>
              <p>Thay đổi chưa lưu</p>
              <h2 id="unsaved-modal-title">Bạn muốn xử lý thế nào?</h2>
            </div>
          </header>

          <div class="admin-ai-drafts-modal__body">
            <p>Đóng panel hoặc chuyển bản nháp lúc này có thể làm mất thay đổi vừa nhập.</p>
          </div>

          <footer class="admin-ai-drafts-modal__footer--three-actions">
            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              @click="handleUnsavedDecision('continue')"
            >
              Tiếp tục chỉnh sửa
            </AppButton>
            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              @click="handleUnsavedDecision('discard')"
            >
              Bỏ thay đổi
            </AppButton>
            <AppButton
              type="button"
              size="sm"
              :disabled="processingDraftId === selectedDraft?.id"
              @click="handleUnsavedDecision('save')"
            >
              Lưu và tiếp tục
            </AppButton>
          </footer>
        </section>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.admin-ai-drafts-review {
  --draft-surface: var(--color-surface, #ffffff);
  --draft-surface-muted: var(--color-surface-muted, #f8fafc);
  --draft-border: var(--color-border, #dce4ee);
  --draft-ink: var(--color-ink, #172033);
  --draft-muted: var(--color-text-muted, #667085);
  --draft-primary: var(--color-primary, #1e63b6);
  --draft-primary-soft: #eef6ff;
  --draft-success: var(--color-success, #23714b);
  --draft-success-soft: #edf8f2;
  --draft-warning: var(--color-warning, #9a5b13);
  --draft-warning-soft: #fff7e6;
  --draft-danger: var(--color-danger, #b42318);
  --draft-danger-soft: #fff1f0;

  display: grid;
  min-width: 0;
  gap: 1rem;
}

.admin-ai-drafts-review :deep(.admin-page-header p) {
  max-width: 72rem;
}

.admin-ai-drafts-review__controls {
  display: grid;
  min-width: 0;
  gap: 0.75rem;
}

.admin-ai-drafts-review__tabs {
  display: flex;
  min-width: 0;
  gap: 0.375rem;
  overflow-x: auto;
  padding-bottom: 0.125rem;
  scrollbar-width: thin;
}

.admin-ai-drafts-review__tabs button {
  display: inline-flex;
  min-height: 2.5rem;
  flex: 0 0 auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid transparent;
  border-radius: 0.625rem;
  background: transparent;
  color: var(--draft-muted);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 700;
  cursor: pointer;
}

.admin-ai-drafts-review__tabs button strong {
  display: inline-flex;
  min-width: 1.5rem;
  min-height: 1.5rem;
  align-items: center;
  justify-content: center;
  padding-inline: 0.375rem;
  border-radius: 999px;
  background: #eef1f5;
  color: #475467;
  font-size: 0.75rem;
}

.admin-ai-drafts-review__tabs button:hover,
.admin-ai-drafts-review__tabs button.is-active {
  border-color: rgba(30, 99, 182, 0.22);
  background: var(--draft-primary-soft);
  color: var(--draft-primary);
}

.admin-ai-drafts-review__tabs button.is-active strong {
  background: var(--draft-primary);
  color: #ffffff;
}

.admin-ai-drafts-review__filter-bar {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(18rem, 1fr) repeat(3, minmax(10.5rem, 13rem));
  gap: 0.625rem;
  padding: 0.75rem;
  border: 1px solid var(--draft-border);
  border-radius: 0.875rem;
  background: var(--draft-surface);
  box-shadow: 0 0.125rem 0.5rem rgba(15, 23, 42, 0.035);
}

.admin-ai-drafts-review :deep(.admin-toolbar) {
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  box-shadow: none;
}

.admin-ai-drafts-review :deep(.admin-toolbar input[type='search']),
.admin-ai-drafts-review__filter-field select {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 2.625rem;
  border: 1px solid #cfd8e3;
  border-radius: 0.625rem;
  background: var(--draft-surface);
  color: var(--draft-ink);
  font: inherit;
}

.admin-ai-drafts-review__filter-field {
  display: grid;
  min-width: 0;
  gap: 0.3125rem;
}

.admin-ai-drafts-review__filter-field > span {
  color: #475467;
  font-size: 0.75rem;
  font-weight: 750;
}

.admin-ai-drafts-review__filter-field select {
  padding: 0.5rem 0.625rem;
}

.admin-ai-drafts-review :deep(.admin-toolbar input[type='search']:focus-visible),
.admin-ai-drafts-review__filter-field select:focus-visible {
  border-color: var(--draft-primary);
  outline: 0;
  box-shadow: 0 0 0 0.1875rem rgba(30, 99, 182, 0.16);
}

.admin-ai-drafts-review .admin-action-note {
  min-width: 0;
  margin: 0;
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--draft-border);
  border-inline-start-width: 0.25rem;
  border-radius: 0.625rem;
  background: var(--draft-surface-muted);
  color: var(--draft-muted);
  font-size: 0.875rem;
  line-height: 1.55;
}

.admin-ai-drafts-review .admin-action-note--error {
  border-color: rgba(180, 35, 24, 0.28);
  border-inline-start-color: var(--draft-danger);
  background: var(--draft-danger-soft);
  color: var(--draft-danger);
}

.admin-ai-drafts-review .admin-action-note--warning {
  border-color: rgba(154, 91, 19, 0.25);
  border-inline-start-color: var(--draft-warning);
  background: var(--draft-warning-soft);
  color: #7a4510;
}

.admin-ai-drafts-review__table-panel {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--draft-border);
  border-radius: 0.875rem;
  background: var(--draft-surface);
  box-shadow: 0 0.25rem 0.875rem rgba(15, 23, 42, 0.045);
}

.admin-ai-drafts-review__table-header {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.875rem 1rem;
  border-bottom: 1px solid var(--draft-border);
}

.admin-ai-drafts-review__table-header h2,
.admin-ai-drafts-review__table-header p {
  margin: 0;
}

.admin-ai-drafts-review__table-header h2 {
  color: var(--draft-ink);
  font-size: 1rem;
}

.admin-ai-drafts-review__table-header p {
  margin-top: 0.1875rem;
  color: var(--draft-muted);
  font-size: 0.8125rem;
}

.admin-ai-drafts-review__table-header > strong {
  flex: 0 0 auto;
  color: var(--draft-muted);
  font-size: 0.8125rem;
}

.admin-ai-drafts-review__table-scroll {
  min-width: 0;
  overflow-x: auto;
}

.admin-ai-drafts-review__table {
  width: 100%;
  min-width: 67rem;
  border-collapse: separate;
  border-spacing: 0;
}

.admin-ai-drafts-review__table th,
.admin-ai-drafts-review__table td {
  padding: 0.75rem 0.875rem;
  border-bottom: 1px solid #edf0f4;
  text-align: left;
  vertical-align: middle;
}

.admin-ai-drafts-review__table th {
  background: #f8fafc;
  color: #667085;
  font-size: 0.6875rem;
  font-weight: 800;
  letter-spacing: 0.035em;
  text-transform: uppercase;
  white-space: nowrap;
}

.admin-ai-drafts-review__table tbody tr {
  position: relative;
  background: var(--draft-surface);
  cursor: pointer;
  transition: background-color 140ms ease, box-shadow 140ms ease;
}

.admin-ai-drafts-review__table tbody tr:hover,
.admin-ai-drafts-review__table tbody tr:focus-visible,
.admin-ai-drafts-review__table tbody tr.is-selected {
  background: #f7fbff;
}

.admin-ai-drafts-review__table tbody tr:focus-visible {
  outline: 0.1875rem solid rgba(30, 99, 182, 0.2);
  outline-offset: -0.1875rem;
}

.admin-ai-drafts-review__table tbody tr.is-selected {
  box-shadow: inset 0.25rem 0 0 var(--draft-primary);
}

.admin-ai-drafts-review__word-cell,
.admin-ai-drafts-review__destination-cell {
  display: grid;
  min-width: 0;
  gap: 0.1875rem;
}

.admin-ai-drafts-review__word-cell strong {
  color: var(--draft-ink);
  font-size: 1.0625rem;
  line-height: 1.2;
}

.admin-ai-drafts-review__word-cell span,
.admin-ai-drafts-review__destination-cell span,
.admin-ai-drafts-review__cell-text,
.admin-ai-drafts-review__table time {
  color: var(--draft-muted);
  font-size: 0.8125rem;
  line-height: 1.4;
}

.admin-ai-drafts-review__destination-cell strong {
  color: #344054;
  font-size: 0.8125rem;
}

.admin-ai-drafts-review__status-badge,
.admin-ai-drafts-review .admin-confidence-label,
.admin-ai-drafts-drawer .admin-confidence-label {
  display: inline-flex;
  width: fit-content;
  min-height: 1.625rem;
  align-items: center;
  justify-content: center;
  padding: 0.1875rem 0.5rem;
  border: 1px solid var(--draft-border, #dce4ee);
  border-radius: 999px;
  background: #f7f9fc;
  color: #475467;
  font-size: 0.6875rem;
  font-weight: 800;
  white-space: nowrap;
}

.admin-ai-drafts-review__status-badge.is-ready {
  border-color: rgba(35, 113, 75, 0.22);
  background: var(--draft-success-soft, #edf8f2);
  color: var(--draft-success, #23714b);
}

.admin-ai-drafts-review__status-badge.is-needs_review {
  border-color: rgba(154, 91, 19, 0.22);
  background: var(--draft-warning-soft, #fff7e6);
  color: var(--draft-warning, #9a5b13);
}

.admin-ai-drafts-review__status-badge.is-needs_edit {
  border-color: rgba(180, 35, 24, 0.2);
  background: var(--draft-danger-soft, #fff1f0);
  color: var(--draft-danger, #b42318);
}

.admin-ai-drafts-review .admin-confidence--high,
.admin-ai-drafts-drawer .admin-confidence--high {
  border-color: rgba(35, 113, 75, 0.22);
  background: var(--draft-success-soft, #edf8f2);
  color: var(--draft-success, #23714b);
}

.admin-ai-drafts-review .admin-confidence--medium,
.admin-ai-drafts-drawer .admin-confidence--medium {
  border-color: rgba(154, 91, 19, 0.22);
  background: var(--draft-warning-soft, #fff7e6);
  color: var(--draft-warning, #9a5b13);
}

.admin-ai-drafts-review .admin-confidence--low,
.admin-ai-drafts-drawer .admin-confidence--low {
  border-color: rgba(180, 35, 24, 0.2);
  background: var(--draft-danger-soft, #fff1f0);
  color: var(--draft-danger, #b42318);
}

.admin-ai-drafts-review__open-cell {
  width: 1%;
  white-space: nowrap;
}

.admin-ai-drafts-review__open-cell button {
  min-height: 2rem;
  padding: 0.375rem 0.625rem;
  border: 1px solid rgba(30, 99, 182, 0.25);
  border-radius: 0.5rem;
  background: #ffffff;
  color: var(--draft-primary);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 800;
  cursor: pointer;
}

.admin-ai-drafts-review__table-panel :deep(.admin-pagination) {
  margin: 0;
  padding: 0.75rem 1rem;
  border-top: 0;
  background: #ffffff;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

:global(.admin-ai-drawer-open) {
  overflow: hidden;
}

.admin-ai-drafts-drawer-shell {
  --draft-surface: var(--color-surface, #ffffff);
  --draft-surface-muted: var(--color-surface-muted, #f8fafc);
  --draft-border: var(--color-border, #dce4ee);
  --draft-ink: var(--color-ink, #172033);
  --draft-muted: var(--color-text-muted, #667085);
  --draft-primary: var(--color-primary, #1e63b6);
  --draft-success: var(--color-success, #23714b);
  --draft-success-soft: #edf8f2;
  --draft-warning: var(--color-warning, #9a5b13);
  --draft-warning-soft: #fff7e6;
  --draft-danger: var(--color-danger, #b42318);
  --draft-danger-soft: #fff1f0;

  position: fixed;
  z-index: 1100;
  inset: 0;
}

.admin-ai-drafts-drawer-shell__backdrop {
  position: absolute;
  inset: 0;
  width: 100%;
  border: 0;
  background: rgba(15, 23, 42, 0.38);
  cursor: default;
  backdrop-filter: blur(1px);
}

.admin-ai-drafts-drawer {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  display: grid;
  width: min(44rem, 92vw);
  grid-template-rows: auto minmax(0, 1fr) auto;
  background: var(--draft-surface);
  color: var(--draft-ink);
  box-shadow: -1rem 0 3rem rgba(15, 23, 42, 0.2);
}

.admin-ai-drafts-drawer__header {
  position: relative;
  z-index: 2;
  display: grid;
  gap: 0.75rem;
  padding: 1rem 1.125rem;
  border-bottom: 1px solid var(--draft-border);
  background: rgba(255, 255, 255, 0.98);
}

.admin-ai-drafts-drawer__heading-row {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.admin-ai-drafts-drawer__heading-row h2,
.admin-ai-drafts-drawer__heading-row p {
  margin: 0;
}

.admin-ai-drafts-drawer__heading-row h2 {
  margin-top: 0.1875rem;
  font-size: clamp(1.75rem, 3vw, 2.25rem);
  line-height: 1.05;
}

.admin-ai-drafts-drawer__heading-row > div > p:last-child {
  margin-top: 0.3125rem;
  color: #344054;
  font-weight: 650;
}

.admin-ai-drafts-drawer__eyebrow {
  color: var(--draft-muted);
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.admin-ai-drafts-drawer__close {
  display: inline-flex;
  width: 2.5rem;
  height: 2.5rem;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--draft-border);
  border-radius: 0.625rem;
  background: #ffffff;
  color: #475467;
  font-size: 1.5rem;
  cursor: pointer;
}

.admin-ai-drafts-drawer__header-meta {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.admin-ai-drafts-drawer__header-meta > span:last-child {
  min-width: 0;
  color: var(--draft-muted);
  font-size: 0.75rem;
  overflow-wrap: anywhere;
}

.admin-ai-drafts-drawer__navigation {
  display: flex;
  gap: 0.5rem;
}

.admin-ai-drafts-drawer__navigation button {
  min-height: 2rem;
  padding: 0.375rem 0.625rem;
  border: 1px solid var(--draft-border);
  border-radius: 0.5rem;
  background: #ffffff;
  color: #475467;
  font: inherit;
  font-size: 0.75rem;
  font-weight: 750;
  cursor: pointer;
}

.admin-ai-drafts-drawer__navigation button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.admin-ai-drafts-drawer__body {
  display: grid;
  min-height: 0;
  align-content: start;
  gap: 1rem;
  padding: 1rem 1.125rem 2rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.admin-ai-drafts-drawer__summary-card {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.625rem;
}

.admin-ai-drafts-drawer__summary-card > div {
  display: grid;
  gap: 0.25rem;
  padding: 0.75rem;
  border: 1px solid var(--draft-border);
  border-radius: 0.625rem;
  background: var(--draft-surface-muted);
}

.admin-ai-drafts-drawer__summary-card span {
  color: var(--draft-muted);
  font-size: 0.6875rem;
  font-weight: 800;
  letter-spacing: 0.035em;
  text-transform: uppercase;
}

.admin-ai-drafts-drawer__summary-card strong {
  min-width: 0;
  color: #344054;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

.admin-ai-drafts-drawer .admin-action-note {
  margin: 0;
  padding: 0.75rem 0.875rem;
  border: 1px solid rgba(154, 91, 19, 0.25);
  border-inline-start: 0.25rem solid var(--draft-warning);
  border-radius: 0.625rem;
  background: var(--draft-warning-soft);
  color: #7a4510;
  font-size: 0.8125rem;
  line-height: 1.5;
}

.admin-ai-drafts-drawer__section {
  display: grid;
  gap: 0.875rem;
  padding: 1rem;
  border: 1px solid var(--draft-border);
  border-radius: 0.875rem;
  background: #ffffff;
}

.admin-ai-drafts-drawer__section > header,
.admin-ai-drafts-drawer__section-header-with-action {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.admin-ai-drafts-drawer__section > header > div,
.admin-ai-drafts-drawer__section-header-with-action > div > div {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.admin-ai-drafts-drawer__section h3,
.admin-ai-drafts-drawer__section p {
  margin: 0;
}

.admin-ai-drafts-drawer__section h3 {
  font-size: 0.9375rem;
}

.admin-ai-drafts-drawer__section > header > p,
.admin-ai-drafts-drawer__section-header-with-action > div > p {
  color: var(--draft-muted);
  font-size: 0.75rem;
  line-height: 1.4;
}

.admin-ai-drafts-drawer__section-index {
  display: inline-flex;
  min-width: 1.75rem;
  min-height: 1.75rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.5rem;
  background: #eef6ff;
  color: var(--draft-primary);
  font-size: 0.6875rem;
  font-weight: 850;
}

.admin-ai-drafts-drawer__form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.admin-ai-drafts-drawer__field-wide {
  grid-column: 1 / -1;
}

.admin-ai-drafts-drawer .admin-field {
  display: grid;
  min-width: 0;
  gap: 0.375rem;
}

.admin-ai-drafts-drawer .admin-field > span {
  color: #344054;
  font-size: 0.75rem;
  font-weight: 750;
}

.admin-ai-drafts-drawer .admin-field input,
.admin-ai-drafts-drawer .admin-field select,
.admin-ai-drafts-modal .admin-field textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  border: 1px solid #cfd8e3;
  border-radius: 0.625rem;
  background: #ffffff;
  color: var(--draft-ink);
  font: inherit;
}

.admin-ai-drafts-drawer .admin-field input,
.admin-ai-drafts-drawer .admin-field select {
  min-height: 2.625rem;
  padding: 0.5625rem 0.6875rem;
}

.admin-ai-drafts-drawer .admin-field input:focus-visible,
.admin-ai-drafts-drawer .admin-field select:focus-visible,
.admin-ai-drafts-modal .admin-field textarea:focus-visible {
  border-color: var(--draft-primary);
  outline: 0;
  box-shadow: 0 0 0 0.1875rem rgba(30, 99, 182, 0.16);
}

.admin-ai-drafts-drawer .admin-field input:disabled,
.admin-ai-drafts-drawer .admin-field select:disabled {
  background: #f2f4f7;
  cursor: not-allowed;
}

.admin-ai-drafts-drawer__add-example {
  min-height: 2rem;
  flex: 0 0 auto;
  padding: 0.375rem 0.625rem;
  border: 1px solid rgba(30, 99, 182, 0.25);
  border-radius: 0.5rem;
  background: #ffffff;
  color: var(--draft-primary);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 800;
  cursor: pointer;
}

.admin-ai-drafts-drawer__add-example:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.admin-ai-drafts-drawer__empty-examples {
  padding: 0.75rem;
  border: 1px dashed #cfd8e3;
  border-radius: 0.625rem;
  background: #fafbfc;
  color: var(--draft-muted);
  font-size: 0.8125rem;
  text-align: center;
}

.admin-ai-drafts-drawer__example-card {
  display: grid;
  gap: 0.75rem;
  padding: 0.75rem;
  border: 1px solid var(--draft-border);
  border-radius: 0.75rem;
  background: var(--draft-surface-muted);
}

.admin-ai-drafts-drawer__example-card > header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.admin-ai-drafts-drawer__example-card > header strong {
  font-size: 0.8125rem;
}

.admin-ai-drafts-drawer__example-card > header button {
  border: 0;
  background: transparent;
  color: var(--draft-danger);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 750;
  cursor: pointer;
}

.admin-ai-drafts-drawer__details {
  border: 1px solid var(--draft-border);
  border-radius: 0.75rem;
  background: #ffffff;
  overflow: hidden;
}

.admin-ai-drafts-drawer__details > summary {
  display: flex;
  min-height: 3.75rem;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 0.875rem;
  color: #344054;
  cursor: pointer;
  list-style: none;
}

.admin-ai-drafts-drawer__details > summary::-webkit-details-marker {
  display: none;
}

.admin-ai-drafts-drawer__details > summary > span:first-child {
  display: grid;
  gap: 0.125rem;
}

.admin-ai-drafts-drawer__details > summary small {
  color: var(--draft-muted);
  font-size: 0.75rem;
  font-weight: 500;
}

.admin-ai-drafts-drawer__details > summary > span:last-child {
  color: var(--draft-primary);
  font-size: 0.75rem;
  font-weight: 750;
}

.admin-ai-drafts-drawer__details[open] > summary {
  border-bottom: 1px solid var(--draft-border);
  background: #f8fafc;
}

.admin-ai-drafts-drawer__details-body {
  display: grid;
  gap: 0.75rem;
  padding: 0.875rem;
}

.admin-ai-drafts-drawer__validation-list {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-ai-drafts-drawer__validation-list li {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  color: #7a4510;
  font-size: 0.8125rem;
}

.admin-ai-drafts-drawer__validation-list li > span {
  display: inline-flex;
  width: 1.25rem;
  height: 1.25rem;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--draft-warning-soft);
  font-weight: 850;
}

.admin-ai-drafts-drawer__validation-list li > div {
  display: grid;
  gap: 0.125rem;
}

.admin-ai-drafts-drawer__validation-list code {
  color: #98a2b3;
  font-size: 0.6875rem;
}

.admin-ai-drafts-drawer__validation-success {
  margin: 0;
  color: var(--draft-success);
  font-size: 0.8125rem;
  font-weight: 700;
}

.admin-ai-drafts-drawer__technical-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0;
}

.admin-ai-drafts-drawer__technical-grid > div {
  display: grid;
  min-width: 0;
  gap: 0.125rem;
  padding: 0.625rem;
  border-radius: 0.5rem;
  background: #f8fafc;
}

.admin-ai-drafts-drawer__technical-grid dt {
  color: var(--draft-muted);
  font-size: 0.6875rem;
  font-weight: 800;
  text-transform: uppercase;
}

.admin-ai-drafts-drawer__technical-grid dd {
  min-width: 0;
  margin: 0;
  color: #475467;
  font-size: 0.75rem;
  overflow-wrap: anywhere;
}

.admin-ai-drafts-drawer__evidence summary {
  width: fit-content;
  color: var(--draft-primary);
  font-size: 0.75rem;
  font-weight: 750;
  cursor: pointer;
}

.admin-ai-drafts-drawer__evidence pre {
  box-sizing: border-box;
  width: 100%;
  max-height: 15rem;
  margin: 0.625rem 0 0;
  padding: 0.75rem;
  overflow: auto;
  border: 1px solid #d7dee8;
  border-radius: 0.5rem;
  background: #eef2f7;
  color: #344054;
  font-size: 0.6875rem;
  line-height: 1.5;
}

.admin-ai-drafts-drawer__publish-blockers {
  padding: 0.75rem 0.875rem;
  border: 1px solid rgba(154, 91, 19, 0.25);
  border-radius: 0.625rem;
  background: var(--draft-warning-soft);
  color: #7a4510;
  font-size: 0.8125rem;
}

.admin-ai-drafts-drawer__publish-blockers ul {
  margin: 0.375rem 0 0;
  padding-left: 1.125rem;
}

.admin-ai-drafts-drawer__footer {
  position: relative;
  z-index: 2;
  display: grid;
  gap: 0.75rem;
  padding: 0.875rem 1.125rem 1rem;
  border-top: 1px solid var(--draft-border);
  background: rgba(255, 255, 255, 0.99);
  box-shadow: 0 -0.5rem 1.25rem rgba(15, 23, 42, 0.06);
}

.admin-ai-drafts-drawer__save-state {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.admin-ai-drafts-drawer__save-dot {
  width: 0.625rem;
  height: 0.625rem;
  flex: 0 0 auto;
  border-radius: 999px;
  background: var(--draft-success);
  box-shadow: 0 0 0 0.1875rem rgba(35, 113, 75, 0.12);
}

.admin-ai-drafts-drawer__save-dot.is-dirty {
  background: var(--draft-warning);
  box-shadow: 0 0 0 0.1875rem rgba(154, 91, 19, 0.13);
}

.admin-ai-drafts-drawer__save-state > div {
  display: grid;
  gap: 0.0625rem;
}

.admin-ai-drafts-drawer__save-state strong {
  color: #344054;
  font-size: 0.8125rem;
}

.admin-ai-drafts-drawer__save-state span:last-child {
  color: var(--draft-muted);
  font-size: 0.6875rem;
}

.admin-ai-drafts-drawer__actions,
.admin-ai-drafts-drawer__secondary-actions,
.admin-ai-drafts-drawer__primary-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.admin-ai-drafts-drawer__actions {
  justify-content: space-between;
}

.admin-ai-drafts-drawer :deep(.app-button) {
  min-height: 2.5rem;
  border-radius: 0.625rem;
  white-space: nowrap;
}

.admin-ai-drafts-drawer__primary-actions :deep(.app-button:last-child) {
  font-weight: 800;
}

.admin-ai-drafts-drawer__primary-actions :deep(.app-button[data-testid='draft-reject-button']) {
  border-color: rgba(180, 35, 24, 0.55);
  background: #ffffff;
  color: var(--draft-danger);
}

.admin-ai-drafts-drawer__more-menu {
  position: relative;
}

.admin-ai-drafts-drawer__more-menu > button {
  display: inline-flex;
  width: 2.5rem;
  height: 2.5rem;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--draft-border);
  border-radius: 0.625rem;
  background: #ffffff;
  color: #475467;
  font-size: 1.125rem;
  cursor: pointer;
}

.admin-ai-drafts-drawer__more-popover {
  position: absolute;
  z-index: 5;
  inset-inline-end: 0;
  bottom: calc(100% + 0.5rem);
  display: grid;
  width: 12rem;
  padding: 0.375rem;
  border: 1px solid var(--draft-border);
  border-radius: 0.625rem;
  background: #ffffff;
  box-shadow: 0 0.75rem 2rem rgba(15, 23, 42, 0.14);
}

.admin-ai-drafts-drawer__more-popover button {
  min-height: 2.25rem;
  padding: 0.5rem 0.625rem;
  border: 0;
  border-radius: 0.4375rem;
  background: transparent;
  color: #344054;
  font: inherit;
  font-size: 0.8125rem;
  text-align: left;
  cursor: pointer;
}

.admin-ai-drafts-drawer__more-popover button:hover:not(:disabled) {
  background: #f2f4f7;
}

.admin-ai-drafts-drawer__more-popover button:disabled {
  color: #98a2b3;
  cursor: not-allowed;
}

.admin-ai-drafts-modal-shell {
  --draft-surface: var(--color-surface, #ffffff);
  --draft-border: var(--color-border, #dce4ee);
  --draft-ink: var(--color-ink, #172033);
  --draft-muted: var(--color-text-muted, #667085);
  --draft-primary: var(--color-primary, #1e63b6);
  --draft-danger: var(--color-danger, #b42318);

  position: fixed;
  z-index: 1300;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(15, 23, 42, 0.48);
}

.admin-ai-drafts-modal {
  display: grid;
  width: min(31rem, 100%);
  max-height: calc(100vh - 2rem);
  overflow: auto;
  border: 1px solid var(--draft-border);
  border-radius: 0.875rem;
  background: #ffffff;
  color: var(--draft-ink);
  box-shadow: 0 1.5rem 4rem rgba(15, 23, 42, 0.24);
}

.admin-ai-drafts-modal--danger {
  border-color: rgba(180, 35, 24, 0.28);
}

.admin-ai-drafts-modal--danger > header {
  background: #fff8f7;
}

.admin-ai-drafts-modal > header,
.admin-ai-drafts-modal > footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.875rem 1rem;
}

.admin-ai-drafts-modal > header {
  border-bottom: 1px solid var(--draft-border);
}

.admin-ai-drafts-modal > header h2,
.admin-ai-drafts-modal > header p {
  margin: 0;
}

.admin-ai-drafts-modal > header h2 {
  margin-top: 0.125rem;
  font-size: 1.0625rem;
}

.admin-ai-drafts-modal > header p {
  color: var(--draft-muted);
  font-size: 0.6875rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.admin-ai-drafts-modal > header > button {
  display: inline-flex;
  width: 2.25rem;
  height: 2.25rem;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--draft-border);
  border-radius: 0.5rem;
  background: #ffffff;
  color: #475467;
  font-size: 1.25rem;
  cursor: pointer;
}

.admin-ai-drafts-modal__body {
  display: grid;
  gap: 0.875rem;
  padding: 1rem;
}

.admin-ai-drafts-modal__body p {
  margin: 0;
  color: #475467;
  font-size: 0.875rem;
  line-height: 1.55;
}

.admin-ai-drafts-modal > footer {
  justify-content: flex-end;
  border-top: 1px solid var(--draft-border);
  background: #f8fafc;
}

.admin-ai-drafts-modal__footer--three-actions {
  flex-wrap: wrap;
}

.admin-ai-drafts-modal__reasons {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.admin-ai-drafts-modal__reasons legend {
  margin-bottom: 0.25rem;
  color: #344054;
  font-size: 0.8125rem;
  font-weight: 750;
}

.admin-ai-drafts-modal__reasons label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.25rem;
  padding: 0.4375rem 0.625rem;
  border: 1px solid var(--draft-border);
  border-radius: 0.5rem;
  color: #475467;
  font-size: 0.8125rem;
  cursor: pointer;
}

.admin-ai-drafts-modal__reasons input {
  margin: 0;
}

.admin-ai-drafts-modal .admin-field {
  display: grid;
  gap: 0.375rem;
}

.admin-ai-drafts-modal .admin-field > span {
  color: #344054;
  font-size: 0.8125rem;
  font-weight: 750;
}

.admin-ai-drafts-modal .admin-field textarea {
  min-height: 6rem;
  padding: 0.625rem;
  resize: vertical;
}

.admin-ai-drafts-modal :deep(.app-button) {
  min-height: 2.5rem;
  border-radius: 0.625rem;
}

@media (max-width: 75rem) {
  .admin-ai-drafts-review__filter-bar {
    grid-template-columns: minmax(16rem, 1fr) repeat(3, minmax(9rem, 1fr));
  }
}

@media (max-width: 62rem) {
  .admin-ai-drafts-review__filter-bar {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .admin-ai-drafts-review :deep(.admin-toolbar) {
    grid-column: 1 / -1;
  }
}

@media (max-width: 48rem) {
  .admin-ai-drafts-drawer {
    width: 100%;
  }

  .admin-ai-drafts-review__table-panel {
    overflow: visible;
    border: 0;
    background: transparent;
    box-shadow: none;
  }

  .admin-ai-drafts-review__table-header {
    margin-bottom: 0.625rem;
    border: 1px solid var(--draft-border);
    border-radius: 0.75rem;
    background: #ffffff;
  }

  .admin-ai-drafts-review__table-scroll {
    overflow: visible;
  }

  .admin-ai-drafts-review__table {
    display: block;
    min-width: 0;
  }

  .admin-ai-drafts-review__table thead {
    display: none;
  }

  .admin-ai-drafts-review__table tbody {
    display: grid;
    gap: 0.625rem;
  }

  .admin-ai-drafts-review__table tbody tr {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.625rem;
    padding: 0.75rem;
    border: 1px solid var(--draft-border);
    border-radius: 0.75rem;
    box-shadow: 0 0.125rem 0.5rem rgba(15, 23, 42, 0.035);
  }

  .admin-ai-drafts-review__table td {
    display: grid;
    gap: 0.1875rem;
    padding: 0;
    border: 0;
  }

  .admin-ai-drafts-review__table td::before {
    content: attr(data-label);
    color: #98a2b3;
    font-size: 0.625rem;
    font-weight: 800;
    letter-spacing: 0.035em;
    text-transform: uppercase;
  }

  .admin-ai-drafts-review__table td:first-child,
  .admin-ai-drafts-review__table td:nth-child(5),
  .admin-ai-drafts-review__open-cell {
    grid-column: 1 / -1;
  }

  .admin-ai-drafts-review__open-cell button {
    width: 100%;
  }

  .admin-ai-drafts-review__table-panel :deep(.admin-pagination) {
    margin-top: 0.625rem;
    border: 1px solid var(--draft-border);
    border-radius: 0.75rem;
  }

  .admin-ai-drafts-drawer__actions {
    align-items: stretch;
    flex-direction: column;
  }

  .admin-ai-drafts-drawer__secondary-actions,
  .admin-ai-drafts-drawer__primary-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .admin-ai-drafts-drawer__primary-actions {
    grid-template-columns: auto repeat(2, minmax(0, 1fr));
  }

  .admin-ai-drafts-drawer :deep(.app-button) {
    width: 100%;
  }
}

@media (max-width: 40rem) {
  .admin-ai-drafts-review__filter-bar {
    grid-template-columns: 1fr;
  }

  .admin-ai-drafts-review :deep(.admin-toolbar) {
    grid-column: auto;
  }

  .admin-ai-drafts-review__table-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .admin-ai-drafts-drawer__header,
  .admin-ai-drafts-drawer__body,
  .admin-ai-drafts-drawer__footer {
    padding-inline: 0.75rem;
  }

  .admin-ai-drafts-drawer__summary-card,
  .admin-ai-drafts-drawer__form-grid,
  .admin-ai-drafts-drawer__technical-grid {
    grid-template-columns: 1fr;
  }

  .admin-ai-drafts-drawer__field-wide {
    grid-column: auto;
  }

  .admin-ai-drafts-drawer__section,
  .admin-ai-drafts-drawer__details-body {
    padding: 0.75rem;
  }

  .admin-ai-drafts-drawer__section > header,
  .admin-ai-drafts-drawer__section-header-with-action {
    align-items: flex-start;
    flex-direction: column;
  }

  .admin-ai-drafts-drawer__add-example {
    width: 100%;
  }

  .admin-ai-drafts-drawer__secondary-actions,
  .admin-ai-drafts-drawer__primary-actions {
    grid-template-columns: 1fr;
  }

  .admin-ai-drafts-drawer__primary-actions {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .admin-ai-drafts-drawer__primary-actions :deep(.app-button:last-child) {
    grid-column: 1 / -1;
  }

  .admin-ai-drafts-modal > footer {
    display: grid;
    grid-template-columns: 1fr;
  }

  .admin-ai-drafts-modal :deep(.app-button) {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .admin-ai-drafts-review__table tbody tr {
    transition: none;
  }
}
</style>
