export const PANDA_DRAFT_WORKFLOW_STATES = Object.freeze({
  NEEDS_EDIT: 'needs_edit',
  NEEDS_REVIEW: 'needs_review',
  READY: 'ready',
})

const REJECTED_STATUS = 'rejected'
const VALID_STATUS = 'valid'

function cleanString(value) {
  return String(value ?? '').trim()
}

function uniqueStrings(values = []) {
  return [...new Set(values.map(cleanString).filter(Boolean))]
}

export function hasDraftValidationErrors(validation = {}) {
  const errors = Array.isArray(validation?.errors)
    ? validation.errors.filter(Boolean)
    : []

  return Boolean(
    validation?.status === REJECTED_STATUS
    || validation?.schemaValid === false
    || validation?.autoChecksPassed === false
    || errors.length,
  )
}

export function resolvePandaDraftWorkflowState({
  form = null,
  compatibilityIssue = '',
  draftValidation = {},
  publishValidation = {},
  duplicateBlocked = false,
  lessonSelected = false,
  lessonExists = false,
  lessonPublished = false,
  validationReasonLabel = (reason) => reason,
} = {}) {
  const editIssues = []
  const publishIssues = []
  const reviewIssues = []

  if (!form) {
    const issue = 'Không tìm thấy dữ liệu chỉnh sửa của bản nháp này.'
    editIssues.push(issue)
    publishIssues.push(issue)
  } else {
    if (!cleanString(form.hanzi)) {
      editIssues.push('Chưa nhập chữ Hán.')
      publishIssues.push('Chưa nhập chữ Hán.')
    }
    if (!cleanString(form.pinyin)) {
      editIssues.push('Chưa nhập pinyin.')
      publishIssues.push('Chưa nhập pinyin.')
    }
    if (!cleanString(form.meaningVi)) {
      editIssues.push('Chưa nhập nghĩa tiếng Việt.')
      publishIssues.push('Chưa nhập nghĩa tiếng Việt.')
    }
    if (!cleanString(form.wordType)) {
      editIssues.push('Chưa chọn từ loại.')
      publishIssues.push('Chưa chọn từ loại.')
    }
  }

  if (compatibilityIssue) {
    const issue = `Bản nháp cũ hoặc metadata không tương thích (${compatibilityIssue}).`
    editIssues.push(issue)
    publishIssues.push(issue)
  }

  if (hasDraftValidationErrors(draftValidation)) {
    const firstReason = Array.isArray(draftValidation?.errors)
      ? cleanString(draftValidation.errors[0])
      : ''

    editIssues.push(
      firstReason
        ? `Dữ liệu còn lỗi kiểm tra: ${validationReasonLabel(firstReason)}.`
        : 'Dữ liệu còn lỗi kiểm tra ngữ nghĩa.',
    )
  }

  if (duplicateBlocked) {
    reviewIssues.push('Có cảnh báo trùng với từ vựng chính thức.')
  }

  if (!lessonSelected) {
    reviewIssues.push('Chưa chọn bài học đích.')
  } else if (!lessonExists) {
    reviewIssues.push('Không tìm thấy bài học đã chọn.')
  } else if (!lessonPublished) {
    reviewIssues.push('Bài học đích chưa được xuất bản.')
  }

  if (hasDraftValidationErrors(publishValidation)) {
    const firstReason = Array.isArray(publishValidation?.errors)
      ? cleanString(publishValidation.errors[0])
      : ''

    const issue = firstReason
      ? `Chưa vượt kiểm tra xuất bản: ${validationReasonLabel(firstReason)}.`
      : 'Chưa vượt kiểm tra xuất bản.'

    editIssues.push(issue)
    publishIssues.push(issue)
  } else if (publishValidation?.status !== VALID_STATUS) {
    reviewIssues.push('Bản nháp vẫn cần quản trị viên xác minh trước khi xuất bản.')
  }

  const approvalIssues = uniqueStrings([
    ...publishIssues,
    ...reviewIssues,
  ])

  if (editIssues.length) {
    return {
      status: PANDA_DRAFT_WORKFLOW_STATES.NEEDS_EDIT,
      publishReady: false,
      editIssues: uniqueStrings(editIssues),
      reviewIssues: uniqueStrings(reviewIssues),
      approvalIssues,
    }
  }

  if (reviewIssues.length) {
    return {
      status: PANDA_DRAFT_WORKFLOW_STATES.NEEDS_REVIEW,
      publishReady: false,
      editIssues: [],
      reviewIssues: uniqueStrings(reviewIssues),
      approvalIssues,
    }
  }

  return {
    status: PANDA_DRAFT_WORKFLOW_STATES.READY,
    publishReady: true,
    editIssues: [],
    reviewIssues: [],
    approvalIssues: [],
  }
}
