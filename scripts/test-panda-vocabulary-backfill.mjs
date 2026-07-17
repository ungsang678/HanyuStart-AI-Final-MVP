import assert from 'node:assert/strict'

import {
  EXPECTED_FIREBASE_PROJECT_ID,
  assertBackfillProject,
  buildVocabularyLookupPatch,
  classifyLookupCollisions,
  needsVocabularyLookupBackfill,
} from './backfill-panda-vocabulary-lookup-keys.mjs'

const current = {
  hanzi: '草莓',
  pinyin: 'cǎoméi',
  meaningVi: 'dâu tây',
  lessonStatus: 'published',
}
const patch = buildVocabularyLookupPatch(current)
assert.ok(patch.lookupKeys.includes('vi:dâu tây'))
assert.ok(patch.lookupKeys.includes('vi_nt:dau tay'))
assert.equal(needsVocabularyLookupBackfill({ ...current, ...patch }, patch), false)
assert.equal(needsVocabularyLookupBackfill(current, patch), true)

const aliasPatch = buildVocabularyLookupPatch({
  hanzi: '嫂子',
  pinyin: 'sǎozi',
  meaningVi: 'chị dâu; vợ của anh trai',
  lessonStatus: 'published',
})
assert.ok(aliasPatch.lookupKeys.includes('vi:chị dâu'))
assert.ok(aliasPatch.lookupKeys.includes('vi:vợ của anh trai'))
assert.ok(aliasPatch.lookupKeys.includes('vi_nt:chi dau'))
assert.ok(aliasPatch.lookupKeys.includes('vi_nt:vo cua anh trai'))
assert.ok(aliasPatch.lookupKeys.includes('py:saozi'))

const collisions = classifyLookupCollisions([
  { path: 'a', hanzi: '草莓', meaningVi: 'dâu tây', lookupKeys: ['vi_nt:dau tay', 'vi:dâu tây'] },
  { path: 'b', hanzi: '手疼', meaningVi: 'đau tay', lookupKeys: ['vi_nt:dau tay', 'vi:đau tay'] },
  { path: 'c', hanzi: '草莓', meaningVi: 'dâu tây', lookupKeys: ['vi:dâu tây'] },
])
assert.equal(collisions.find((item) => item.key === 'vi_nt:dau tay')?.severity, 'warning')
assert.equal(collisions.find((item) => item.key === 'vi:dâu tây')?.classification, 'duplicate_semantic_documents')
assert.equal(collisions.find((item) => item.key === 'vi:dâu tây')?.severity, 'blocking')

assert.doesNotThrow(() => assertBackfillProject({
  actualProjectId: EXPECTED_FIREBASE_PROJECT_ID,
  requestedProjectId: EXPECTED_FIREBASE_PROJECT_ID,
}))
assert.throws(() => assertBackfillProject({ actualProjectId: 'wrong-project' }), /does not match/)
assert.throws(() => assertBackfillProject({
  actualProjectId: EXPECTED_FIREBASE_PROJECT_ID,
  requestedProjectId: 'wrong-project',
}), /Project guard rejected/)

console.log('PASS test:panda-vocabulary-backfill')
