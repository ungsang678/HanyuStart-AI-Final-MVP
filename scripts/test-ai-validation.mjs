import assert from 'node:assert/strict'

import {
  validateVocabularyCandidate,
  VOCABULARY_VALIDATION_REASONS,
  VOCABULARY_VALIDATOR_VERSION,
} from '../src/services/ai/hanyu-panda/panda-vocabulary-validation.js'
import { createPandaAnswer } from '../src/services/ai/hanyu-panda/panda-answer-normalizer.js'
import { PANDA_SOURCES } from '../src/services/ai/hanyu-panda/panda-contract.js'

function canonical(phraseCandidate, direction = 'vi_to_zh', isNoToneInput = false) {
  return {
    schemaVersion: 2,
    rawQuery: phraseCandidate,
    displayQuery: phraseCandidate,
    phraseCandidate,
    phraseCandidateNoTone: phraseCandidate
      .normalize('NFD')
      .replace(/\p{M}+/gu, '')
      .replace(/đ/giu, 'd')
      .toLowerCase(),
    normalizedAccented: phraseCandidate.toLowerCase(),
    normalizedNoTone: phraseCandidate
      .normalize('NFD')
      .replace(/\p{M}+/gu, '')
      .replace(/đ/giu, 'd')
      .toLowerCase(),
    direction,
    isNoToneInput,
    queryHash: 'test-query',
  }
}

const valid = validateVocabularyCandidate({
  hanzi: '草莓',
  pinyin: 'cǎoméi',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    {
      zh: '我喜欢吃草莓。',
      pinyin: 'Wǒ xǐhuān chī cǎoméi.',
      vi: 'Tôi thích ăn dâu tây.',
    },
  ],
  confidence: 'high',
}, { canonicalQuery: canonical('dâu tây') })

assert.equal(valid.acceptedForLearner, true)
assert.equal(valid.validation.status, 'valid')
assert.equal(valid.validation.validatorVersion, VOCABULARY_VALIDATOR_VERSION)

const wrongMeaning = validateVocabularyCandidate({
  hanzi: '手',
  pinyin: 'shǒu',
  meaningVi: 'tay',
  wordType: 'noun',
  examples: [
    { zh: '这是我的手。', pinyin: 'Zhè shì wǒ de shǒu.', vi: 'Đây là tay của tôi.' },
  ],
  confidence: 'high',
}, { canonicalQuery: canonical('dâu tây') })

assert.equal(wrongMeaning.acceptedForLearner, false)
assert.equal(wrongMeaning.validation.status, 'rejected')
assert.ok(wrongMeaning.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.QUERY_MISMATCH))

const forgedMeaning = validateVocabularyCandidate({
  hanzi: '手',
  pinyin: 'shǒu',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    { zh: '这是我的手。', pinyin: 'Zhè shì wǒ de shǒu.', vi: 'Đây là dâu tây.' },
  ],
  confidence: 'high',
}, { canonicalQuery: canonical('dâu tây') })

assert.equal(forgedMeaning.validation.status, 'rejected')
assert.ok(forgedMeaning.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.REVERSE_LOOKUP_MISMATCH))

const wrongHeadword = validateVocabularyCandidate({
  hanzi: '手',
  pinyin: 'shǒu',
  meaningVi: 'tay',
  wordType: 'noun',
  examples: [
    { zh: '我喜欢吃草莓。', pinyin: 'Wǒ xǐhuān chī cǎoméi.', vi: 'Tôi thích ăn dâu tây.' },
  ],
  confidence: 'high',
}, { canonicalQuery: canonical('草莓', 'zh_to_vi') })

assert.equal(wrongHeadword.validation.status, 'rejected')
assert.ok(wrongHeadword.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.HEADWORD_MISMATCH))

const wrongExample = validateVocabularyCandidate({
  hanzi: '草莓',
  pinyin: 'cǎoméi',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    { zh: '我喜欢苹果。', pinyin: 'Wǒ xǐhuān píngguǒ.', vi: 'Tôi thích dâu tây.' },
  ],
  confidence: 'high',
}, { canonicalQuery: canonical('dâu tây') })

assert.equal(wrongExample.validation.status, 'rejected')
assert.ok(wrongExample.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.EXAMPLE_TARGET_MISSING))

const wrongPinyin = validateVocabularyCandidate({
  hanzi: '草莓',
  pinyin: 'shǒu',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    { zh: '我喜欢吃草莓。', pinyin: 'Wǒ xǐhuān chī shǒu.', vi: 'Tôi thích ăn dâu tây.' },
  ],
  confidence: 'high',
}, { canonicalQuery: canonical('dâu tây') })

assert.equal(wrongPinyin.validation.status, 'rejected')
assert.ok(wrongPinyin.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.PINYIN_ALIGNMENT_MISMATCH))

const malformed = validateVocabularyCandidate('{not-json', {
  canonicalQuery: canonical('dâu tây'),
})
assert.equal(malformed.acceptedForLearner, false)
assert.equal(malformed.eligibleForDraft, false)
assert.equal(malformed.validation.status, 'rejected')
assert.ok(malformed.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.INVALID_SCHEMA))

const duplicateExamples = validateVocabularyCandidate({
  hanzi: '草莓',
  pinyin: 'cǎoméi',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    { zh: '我喜欢吃草莓。', pinyin: 'Wǒ xǐhuān chī cǎoméi.', vi: 'Tôi thích ăn dâu tây.' },
    { zh: '我喜欢吃草莓。', pinyin: 'Wǒ xǐhuān chī cǎoméi.', vi: 'Tôi thích ăn dâu tây.' },
  ],
  confidence: 'high',
}, { canonicalQuery: canonical('dâu tây') })
assert.equal(duplicateExamples.validation.status, 'rejected')
assert.ok(duplicateExamples.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.DUPLICATE_EXAMPLES))

const lowConfidence = validateVocabularyCandidate({
  hanzi: '草莓',
  pinyin: 'cǎoméi',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    { zh: '我喜欢吃草莓。', pinyin: 'Wǒ xǐhuān chī cǎoméi.', vi: 'Tôi thích ăn dâu tây.' },
  ],
  confidence: 'low',
}, { canonicalQuery: canonical('dâu tây') })
assert.equal(lowConfidence.acceptedForLearner, false)
assert.equal(lowConfidence.eligibleForDraft, true)
assert.equal(lowConfidence.validation.status, 'requires_review')
assert.ok(lowConfidence.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.LOW_CONFIDENCE))
assert.ok(lowConfidence.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.REQUIRES_REVIEW))

const unknownReview = validateVocabularyCandidate({
  hanzi: '测试菜',
  pinyin: 'cèshì cài',
  meaningVi: 'món thử nghiệm',
  wordType: 'noun',
  examples: [
    { zh: '这是测试菜。', pinyin: 'Zhè shì cèshì cài.', vi: 'Đây là món thử nghiệm.' },
  ],
  confidence: 'medium',
}, { canonicalQuery: canonical('món thử nghiệm') })
assert.equal(unknownReview.acceptedForLearner, false)
assert.equal(unknownReview.eligibleForDraft, true)
assert.equal(unknownReview.validation.status, 'requires_review')
assert.ok(unknownReview.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.TRUSTED_EVIDENCE_MISSING))
assert.ok(unknownReview.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.REQUIRES_REVIEW))

const unknownRuntime = validateVocabularyCandidate({
  hanzi: '测试菜',
  pinyin: 'cèshì cài',
  meaningVi: 'món thử nghiệm',
  wordType: 'noun',
  examples: [
    { zh: '这是测试菜。', pinyin: 'Zhè shì cèshì cài.', vi: 'Đây là một món dùng để thử nghiệm.' },
  ],
  confidence: 'medium',
}, {
  canonicalQuery: canonical('món thử nghiệm'),
  validationMode: 'ai_runtime',
})
assert.equal(unknownRuntime.acceptedForLearner, true)
assert.equal(unknownRuntime.validation.status, 'valid')
assert.equal(unknownRuntime.validation.verificationLevel, 'ai_generated')
assert.ok(unknownRuntime.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.TRUSTED_EVIDENCE_MISSING))
assert.ok(!unknownRuntime.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.REQUIRES_REVIEW))

const unknownRuntimeMismatch = validateVocabularyCandidate({
  hanzi: '花红',
  pinyin: 'huā hóng',
  meaningVi: 'màu đỏ của hoa',
  wordType: 'noun',
  examples: [
    { zh: '这里有花红。', pinyin: 'Zhèlǐ yǒu huā hóng.', vi: 'Ở đây có màu đỏ của hoa.' },
  ],
  confidence: 'high',
}, {
  canonicalQuery: canonical('hoa hồng'),
  validationMode: 'ai_runtime',
})
assert.equal(unknownRuntimeMismatch.acceptedForLearner, true)
assert.equal(unknownRuntimeMismatch.validation.status, 'valid')
assert.ok(unknownRuntimeMismatch.validation.reasonCodes.includes(VOCABULARY_VALIDATION_REASONS.TRUSTED_EVIDENCE_MISSING))

const protectedAnswer = createPandaAnswer({
  ok: true,
  status: 'success',
  source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
  type: 'vocabulary',
  title: 'Raw wrong result',
  answer: '手 nghĩa là dâu tây.',
  cards: [{ label: 'Hanzi', value: '手' }],
  data: { vocabulary: { hanzi: '手' } },
  validation: forgedMeaning.validation,
})

assert.equal(protectedAnswer.ok, false)
assert.equal(protectedAnswer.status, 'rejected')
assert.equal(protectedAnswer.cards.length, 0)
assert.equal(protectedAnswer.data, null)
assert.notEqual(protectedAnswer.answer, '手 nghĩa là dâu tây.')

const protectedReviewAnswer = createPandaAnswer({
  ok: true,
  status: 'success',
  source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
  type: 'vocabulary',
  title: 'Raw review result',
  answer: '测试菜 nghĩa là món thử nghiệm.',
  cards: [{ label: 'Hanzi', value: '测试菜' }],
  data: { vocabulary: unknownReview.data },
  validation: unknownReview.validation,
})
assert.equal(protectedReviewAnswer.ok, false)
assert.equal(protectedReviewAnswer.status, 'pending_review')
assert.equal(protectedReviewAnswer.cards.length, 0)
assert.equal(protectedReviewAnswer.data, null)
assert.notEqual(protectedReviewAnswer.answer, '测试菜 nghĩa là món thử nghiệm.')

const runtimeAiAnswer = createPandaAnswer({
  ok: true,
  status: 'success',
  source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
  type: 'vocabulary',
  title: 'AI runtime result',
  answer: '测试菜 nghĩa là món thử nghiệm.',
  cards: [{ label: 'Hanzi', value: '测试菜' }],
  data: { vocabulary: unknownRuntime.data },
  validation: unknownRuntime.validation,
})
assert.equal(runtimeAiAnswer.ok, true)
assert.equal(runtimeAiAnswer.status, 'success')
assert.equal(runtimeAiAnswer.cards.length, 1)
assert.equal(runtimeAiAnswer.data.vocabulary.hanzi, '测试菜')

console.table([
  { case: 'dâu tây → 草莓', status: valid.validation.status, reasons: valid.validation.reasonCodes.join(',') },
  { case: 'dâu tây → 手/tay', status: wrongMeaning.validation.status, reasons: wrongMeaning.validation.reasonCodes.join(',') },
  { case: 'dâu tây → 手/dâu tây', status: forgedMeaning.validation.status, reasons: forgedMeaning.validation.reasonCodes.join(',') },
  { case: '草莓 query → 手 headword', status: wrongHeadword.validation.status, reasons: wrongHeadword.validation.reasonCodes.join(',') },
])
console.log('PASS test:ai-validation')
