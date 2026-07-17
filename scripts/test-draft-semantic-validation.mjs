import assert from 'node:assert/strict'

import {
  getVocabularyDraftId,
  normalizeVocabularyKey,
  __test__,
} from '../src/services/firestore/ai-vocabulary-draft-service.js'
import {
  validateVocabularyCandidate,
} from '../src/services/ai/hanyu-panda/panda-vocabulary-validation.js'

function canonical(phraseCandidate) {
  const noTone = phraseCandidate
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase()
  return {
    schemaVersion: 2,
    rawQuery: phraseCandidate,
    displayQuery: phraseCandidate,
    phraseCandidate,
    phraseCandidateNoTone: noTone,
    normalizedAccented: phraseCandidate.toLowerCase(),
    normalizedNoTone: noTone,
    direction: 'vi_to_zh',
    isNoToneInput: phraseCandidate.toLowerCase() === noTone,
    queryHash: `test-${phraseCandidate}`,
  }
}

assert.notEqual(
  getVocabularyDraftId(canonical('dâu tây')),
  getVocabularyDraftId(canonical('đau tay')),
  'accented meanings must not share a draft id',
)
assert.notEqual(
  normalizeVocabularyKey(canonical('dâu tây')),
  normalizeVocabularyKey(canonical('dau tay')),
  'accented and ambiguous no-tone query must not share a canonical key',
)

const forgedValidationDraft = {
  query: 'dâu tây',
  canonicalQuery: canonical('dâu tây'),
  hanzi: '手',
  pinyin: 'shǒu',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    { zh: '这是我的手。', pinyin: 'Zhè shì wǒ de shǒu.', vi: 'Đây là dâu tây.' },
  ],
  validationStatus: 'valid',
  localValidation: { status: 'valid' },
}

const revalidated = __test__.getEffectiveDraftValidation(forgedValidationDraft)
assert.equal(revalidated.status, 'rejected')
assert.equal(revalidated.eligibleForDraft, false)
assert.ok(revalidated.reasonCodes.includes('reverse_lookup_mismatch'))

const unknownDraft = {
  query: 'món thử nghiệm',
  canonicalQuery: canonical('món thử nghiệm'),
  hanzi: '测试菜',
  pinyin: 'cèshì cài',
  meaningVi: 'món thử nghiệm',
  wordType: 'noun',
  examples: [
    { zh: '这是测试菜。', pinyin: 'Zhè shì cèshì cài.', vi: 'Đây là món thử nghiệm.' },
  ],
  confidence: 'medium',
}

const draftValidation = __test__.getEffectiveDraftValidation(unknownDraft)
assert.equal(draftValidation.status, 'requires_review')
assert.equal(draftValidation.eligibleForDraft, true)
assert.equal(draftValidation.acceptedForLearner, false)

const runtimeValidation = validateVocabularyCandidate(unknownDraft, {
  canonicalQuery: canonical('món thử nghiệm'),
  validationMode: 'ai_runtime',
})
assert.equal(runtimeValidation.validation.status, 'valid')
assert.equal(runtimeValidation.acceptedForLearner, true)
assert.equal(runtimeValidation.validation.verificationLevel, 'ai_generated')

const canonicalUnknown = canonical('món thử nghiệm')
const locallyRevalidated = validateVocabularyCandidate(unknownDraft, {
  canonicalQuery: canonicalUnknown,
  validationMode: 'draft',
})
const normalizedPayload = __test__.normalizeDraftPayload({
  rawQuery: 'món thử nghiệm',
  canonicalQuery: canonicalUnknown,
  result: locallyRevalidated.data,
  localValidation: locallyRevalidated,
  workerValidation: { status: 'valid' },
  aiProvider: 'cloudflare_workers_ai',
  aiModel: '@cf/test',
  requestedBy: 'learner-a',
})
assert.deepEqual(normalizedPayload.canonicalQuery, canonicalUnknown)
assert.equal(normalizedPayload.queryHash, canonicalUnknown.queryHash)
assert.equal(normalizedPayload.validatorVersion, 3)
assert.equal(normalizedPayload.reviewStatus, 'requires_review')
assert.equal(normalizedPayload.validationStatus, 'requires_review')
assert.ok(normalizedPayload.validationReasonCodes.includes('requires_review'))
assert.equal(normalizedPayload.workerValidation.status, 'valid')
assert.equal(normalizedPayload.localValidation.status, 'requires_review')

const publishValidation = __test__.getEffectiveDraftValidation(
  unknownDraft,
  {},
  { validationMode: 'publish' },
)
assert.equal(publishValidation.status, 'valid')
assert.equal(publishValidation.acceptedForLearner, true)


const noExampleDraft = {
  ...unknownDraft,
  examples: [],
}

const noExampleDraftValidation = __test__.getEffectiveDraftValidation(
  noExampleDraft,
  {},
  { validationMode: 'draft' },
)
assert.equal(noExampleDraftValidation.status, 'requires_review')
assert.equal(noExampleDraftValidation.eligibleForDraft, true)
assert.equal(noExampleDraftValidation.errors.includes('invalid_schema'), false)
assert.ok(noExampleDraftValidation.warnings.includes('examples_missing'))

const noExamplePublishValidation = __test__.getEffectiveDraftValidation(
  noExampleDraft,
  {},
  { validationMode: 'publish' },
)
assert.equal(noExamplePublishValidation.status, 'valid')
assert.equal(noExamplePublishValidation.errors.length, 0)

const paraphraseDraft = {
  query: 'chị dâu',
  canonicalQuery: canonical('chị dâu'),
  hanzi: '嫂子',
  pinyin: 'sǎozi',
  meaningVi: 'chị dâu; vợ của anh trai',
  wordType: 'noun',
  examples: [
    {
      zh: '这是我嫂子。',
      pinyin: 'Zhè shì wǒ sǎozi.',
      vi: 'Đây là chị dâu của tôi.',
    },
  ],
  confidence: 'medium',
}

const paraphraseDraftValidation = __test__.getEffectiveDraftValidation(
  paraphraseDraft,
  {},
  { validationMode: 'draft' },
)
assert.equal(paraphraseDraftValidation.status, 'requires_review')
assert.equal(paraphraseDraftValidation.eligibleForDraft, true)
assert.equal(paraphraseDraftValidation.errors.includes('query_mismatch'), false)
assert.ok(paraphraseDraftValidation.warnings.includes('trusted_evidence_missing'))
assert.equal(paraphraseDraftValidation.data.examples.length, 1)

const paraphrasePublishValidation = __test__.getEffectiveDraftValidation(
  paraphraseDraft,
  {},
  { validationMode: 'publish' },
)
assert.equal(paraphrasePublishValidation.status, 'valid')
assert.equal(paraphrasePublishValidation.errors.length, 0)
assert.equal(paraphrasePublishValidation.acceptedForLearner, true)

const reviewableExampleDraft = {
  ...paraphraseDraft,
  examples: [
    {
      zh: '这是她。',
      pinyin: 'Zhè shì tā.',
      vi: 'Đây là cô ấy.',
    },
  ],
}
const reviewableExampleValidation = __test__.getEffectiveDraftValidation(
  reviewableExampleDraft,
  {},
  { validationMode: 'draft' },
)
assert.equal(reviewableExampleValidation.eligibleForDraft, true)
assert.equal(reviewableExampleValidation.errors.length, 0)
assert.ok(reviewableExampleValidation.warnings.includes('example_target_missing'))
assert.equal(reviewableExampleValidation.data.examples.length, 0)

const permissionError = Object.assign(
  new Error('Missing or insufficient permissions.'),
  { code: 'permission-denied' },
)
const annotatedPermissionError = __test__.annotateDraftOperationError(
  permissionError,
  {
    operation: 'publish_transaction',
    draftId: 'draft-test',
    lessonId: 'lesson-published',
  },
)
assert.equal(annotatedPermissionError.code, 'permission-denied')
assert.equal(annotatedPermissionError.operation, 'publish_transaction')
assert.equal(annotatedPermissionError.draftContext.draftId, 'draft-test')
assert.equal(annotatedPermissionError.draftContext.lessonId, 'lesson-published')

console.log('PASS test:draft-semantic-validation')
