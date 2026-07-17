import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  PANDA_DRAFT_WORKFLOW_STATES,
  hasDraftValidationErrors,
  resolvePandaDraftWorkflowState,
} from '../src/services/ai/hanyu-panda/panda-draft-workflow.js'
import {
  __test__ as draftServiceTest,
} from '../src/services/firestore/ai-vocabulary-draft-service.js'

function canonical(phraseCandidate) {
  const normalizedNoTone = phraseCandidate
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase()

  return {
    schemaVersion: 2,
    rawQuery: phraseCandidate,
    displayQuery: phraseCandidate,
    phraseCandidate,
    phraseCandidateNoTone: normalizedNoTone,
    normalizedAccented: phraseCandidate.toLowerCase(),
    normalizedNoTone,
    direction: 'vi_to_zh',
    isNoToneInput: phraseCandidate.toLowerCase() === normalizedNoTone,
    queryHash: `admin-workflow-${normalizedNoTone}`,
  }
}

const sisterInLawDraft = {
  query: 'chị dâu',
  canonicalQuery: canonical('chị dâu'),
  hanzi: '嫂子',
  pinyin: 'sǎozi',
  meaningVi: 'chị dâu; vợ của anh trai',
  wordType: 'noun',
  partOfSpeech: 'noun',
  examples: [{
    zh: '这是我嫂子。',
    pinyin: 'Zhè shì wǒ sǎozi.',
    vi: 'Đây là chị dâu của tôi.',
  }],
  confidence: 'medium',
}

const validDraftValidation = draftServiceTest.getEffectiveDraftValidation(
  sisterInLawDraft,
  {},
  { validationMode: 'draft' },
)
const validPublishValidation = draftServiceTest.getEffectiveDraftValidation(
  sisterInLawDraft,
  {},
  { validationMode: 'publish' },
)

assert.equal(validDraftValidation.status, 'requires_review')
assert.equal(validDraftValidation.eligibleForDraft, true)
assert.equal(validPublishValidation.status, 'valid')
assert.deepEqual(validPublishValidation.errors, [])

const completeForm = {
  ...sisterInLawDraft,
  wordType: 'noun',
}

const ready = resolvePandaDraftWorkflowState({
  form: completeForm,
  draftValidation: validDraftValidation,
  publishValidation: validPublishValidation,
  lessonSelected: true,
  lessonExists: true,
  lessonPublished: true,
})

assert.equal(ready.status, PANDA_DRAFT_WORKFLOW_STATES.READY)
assert.equal(ready.publishReady, true)
assert.deepEqual(ready.approvalIssues, [])

const needsReview = resolvePandaDraftWorkflowState({
  form: completeForm,
  draftValidation: validDraftValidation,
  publishValidation: validPublishValidation,
  lessonSelected: false,
})

assert.equal(needsReview.status, PANDA_DRAFT_WORKFLOW_STATES.NEEDS_REVIEW)
assert.equal(needsReview.publishReady, false)
assert.ok(needsReview.approvalIssues.includes('Chưa chọn bài học đích.'))

const needsEdit = resolvePandaDraftWorkflowState({
  form: completeForm,
  draftValidation: {
    status: 'rejected',
    schemaValid: true,
    autoChecksPassed: false,
    errors: ['example_pinyin_mismatch'],
  },
  publishValidation: validPublishValidation,
  lessonSelected: true,
  lessonExists: true,
  lessonPublished: true,
  validationReasonLabel: (reason) => ({
    example_pinyin_mismatch: 'Pinyin trong ví dụ không khớp từ mục tiêu',
  }[reason] || reason),
})

assert.equal(needsEdit.status, PANDA_DRAFT_WORKFLOW_STATES.NEEDS_EDIT)
assert.equal(needsEdit.publishReady, false)
assert.match(needsEdit.editIssues[0], /Pinyin trong ví dụ/)
assert.deepEqual(
  needsEdit.approvalIssues,
  [],
  'draft-mode errors classify the queue but do not directly block publish',
)
assert.equal(hasDraftValidationErrors(validDraftValidation), false)
assert.equal(hasDraftValidationErrors({
  status: 'rejected',
  schemaValid: false,
  autoChecksPassed: false,
  errors: ['invalid_schema'],
}), true)

const draftServiceSource = await readFile(
  new URL('../src/services/firestore/ai-vocabulary-draft-service.js', import.meta.url),
  'utf8',
)

assert.match(
  draftServiceSource,
  /aiProvider\s*=\s*DEFAULT_AI_DRAFT_PROVIDER/,
  'createVocabularyDraft must use a default value for aiProvider',
)
assert.doesNotMatch(
  draftServiceSource,
  /aiProvider\s*:\s*DEFAULT_AI_DRAFT_PROVIDER/,
  'aiProvider must not be destructured as an alias',
)

const adminViewSource = await readFile(
  new URL('../src/views/admin/AdminAiDraftsView.vue', import.meta.url),
  'utf8',
)

assert.match(
  adminViewSource,
  /resolvePandaDraftWorkflowState/,
  'admin draft view must use the shared workflow resolver',
)
assert.match(
  adminViewSource,
  /Tất cả đang xử lý/,
  'aggregate tab must not be presented as an exclusive workflow state',
)
assert.doesNotMatch(
  adminViewSource,
  /!items\.some\(\(draft\) => draft\.id === selectedDraftId\.value\)[\s\S]{0,120}selectedDraftId\.value = ''/,
  'filter changes must not silently close a dirty draft drawer',
)

console.log('PASS test:admin-ai-draft-workflow')
