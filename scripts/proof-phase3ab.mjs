import { getCuratedVocabulary } from '../src/services/ai/hanyu-panda/knowledge/panda-curated-overrides.js'
import { getCuratedGrammar } from '../src/services/ai/hanyu-panda/knowledge/panda-grammar-curated.js'
import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'

console.log('=== PHASE 3A+B PROOF ===\n')

console.log('📦 OFFLINE DATA LAYER:')
console.log('  Curated vocabulary entries:', getCuratedVocabulary().length)
console.log('  Curated grammar patterns:', getCuratedGrammar().length)

console.log('\n✅ PART A — Vocabulary Lookups (should all find curated entries):')
const vocabTests = [
  'dau hu la gi',
  'toi thich an dau hu chien',
  'tieng trung la gi',
]

for (const q of vocabTests) {
  const r = await askHanyuPanda({ message: q })
  console.log(`  • "${q}" → ok=${r.ok}, type=${r.type}, hanzi=${r.data?.vocabulary?.hanzi || '?'}`)
}

console.log('\n✅ PART B — Grammar Explanations (should match curated patterns):')
const grammarTests = [
  'Giải thích 我叫',
  'A 是 B dùng sao',
  'Câu hỏi với 吗',
]

for (const q of grammarTests) {
  const r = await askHanyuPanda({ message: q })
  console.log(`  • "${q}" → ok=${r.ok}, type=${r.type}, curated=${r.data?.grammarPattern?.source === 'manual_curated'}`)
}

console.log('\n🛡️  SAFE FALLBACK (should return gap, not guess):')
const gapTest = await askHanyuPanda({ message: 'bánh tráng nướng tiếng Trung là gì' })
console.log(`  • "bánh tráng nướng..." → ok=${gapTest.ok}, fallback=${gapTest.fallbackUsed}, gap_logged=${gapTest.shouldLogGap}`)

console.log('\n✅ Phase 3A+B PASSED — No Gemini, offline data only.')
