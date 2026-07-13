import { getPandaKnowledgeIndex } from '../src/services/ai/hanyu-panda/knowledge/panda-knowledge-index.js'
import { extractPandaEntities } from '../src/services/ai/hanyu-panda/panda-entity-service.js'
import { findVocabularyByVietnamese } from '../src/services/ai/hanyu-panda/knowledge/panda-knowledge-index.js'
import { classifyPandaIntent, PANDA_INTENTS } from '../src/services/ai/hanyu-panda/panda-intent-service.js'

const idx = getPandaKnowledgeIndex()
const kwMap = idx.vocabularyByNormalizedKeyword

console.log('=== Vocabulary entries matching "trung" OR "dau" OR "hu" OR "banh" OR "trang" OR "nuong" ===')
for (const [key, items] of kwMap) {
  const low = key.toLowerCase()
  if (low.includes('trung') || low.includes('dau') || low.includes('hu') || low.includes('banh') || low.includes('trang') || low.includes('nuong')) {
    console.log(key, '->', items.map(i => i.hanzi + ' (' + i.meaningVi + ')').join(', '))
  }
}

console.log('\n=== Entity extraction detail ===')
const queries = [
  { label: '1', text: 'dau hu tieng trung la gi' },
  { label: '2', text: 'dau hu tieng trung la gi' },
  { label: '3', text: 'dau hu chien tieng Trung la gi' },
  { label: '4', text: 'toi thich an dau hu chien' },
  { label: '5', text: 'wo xi huan an dau hu chien' },
  { label: '6', text: 'banh trang nuong tieng Trung la gi' },
  { label: '7', text: 'tieng Trung la gi' },
  { label: '8', text: '汉语 nghia la gi' },
  { label: '9', text: 'Giai thich tu 你好' },
]
for (const q of queries) {
  const ent = extractPandaEntities(q.text)
  const intent = classifyPandaIntent(q.text, ent)
  const vocab = findVocabularyByVietnamese(ent.vietnameseText || ent.primaryChineseTerm || '')
  console.log('\n' + q.label + ': [' + q.text + ']')
  console.log('  intent:', intent.intent)
  console.log('  primaryChineseTerm:', ent.primaryChineseTerm)
  console.log('  vietnameseText:', ent.vietnameseText)
  console.log('  translationText:', ent.translationText)
  console.log('  quotedText:', ent.quotedText)
  console.log('  containsChinese:', ent.containsChinese)
  if (vocab && vocab.length) console.log('  vocabMatch:', vocab[0].hanzi, vocab[0].meaningVi)
  else console.log('  vocabMatch: null')
}
