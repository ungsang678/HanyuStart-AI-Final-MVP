import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'

console.log('Grammar keyword matching test:\n')

const grammarQueries = [
  '我叫',
  'wo jiao',
  'tôi tên là',
  'Giải thích mẫu 我叫',
  '是',
  'Câu hỏi 吗',
]

for (const q of grammarQueries) {
  const r = await askHanyuPanda({ message: q })
  const isCurated = r.data?.grammarPattern?.source === 'manual_curated'
  console.log(`  "${q}":`)
  console.log(`    ok=${r.ok}, type=${r.type}, curated=${isCurated}`)
  if (isCurated) console.log(`    grammar: ${r.data?.grammarPattern?.titleVi}`)
  console.log()
}
