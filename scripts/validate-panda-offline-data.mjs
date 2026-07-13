import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getCuratedVocabulary } from '../src/services/ai/hanyu-panda/knowledge/panda-curated-overrides.js'
import { getCuratedGrammar } from '../src/services/ai/hanyu-panda/knowledge/panda-grammar-curated.js'
import { normalizePandaText } from '../src/services/ai/hanyu-panda/knowledge/panda-data-normalizer.js'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const generatedFiles = [
  'src/services/ai/hanyu-panda/data/generated/index.js',
  'src/services/ai/hanyu-panda/data/generated/panda-vocabulary.generated.js',
  'src/services/ai/hanyu-panda/data/generated/panda-hanzi.generated.js',
  'src/services/ai/hanyu-panda/data/generated/panda-grammar.generated.js',
  'src/services/ai/hanyu-panda/data/generated/panda-example-sentences.generated.js',
  'src/services/ai/hanyu-panda/data/generated/panda-translation-patterns.generated.js',
  'src/services/ai/hanyu-panda/data/generated/panda-topics.generated.js',
]

const requiredVocabulary = [
  {
    id: 'curated-dau-hu',
    hanzi: '豆腐',
    pinyin: 'dòufu',
    meaningVi: 'đậu hũ',
    aliasesVi: ['dau hu', 'tau hu', 'tàu hũ'],
  },
  {
    id: 'curated-dau-hu-chien',
    hanzi: '炸豆腐',
    pinyin: 'zhá dòufu',
    meaningVi: 'đậu hũ chiên',
    aliasesVi: ['dau hu chien'],
  },
  {
    id: 'curated-an-dau-hu-chien',
    hanzi: '吃炸豆腐',
    pinyin: 'chī zhá dòufu',
    meaningVi: 'ăn đậu hũ chiên',
    aliasesVi: ['an dau hu chien'],
  },
  {
    id: 'curated-toi-thich-an-dau-hu-chien',
    hanzi: '我喜欢吃炸豆腐。',
    pinyin: 'Wǒ xǐhuān chī zhá dòufu.',
    meaningVi: 'Tôi thích ăn đậu hũ chiên.',
    aliasesVi: ['toi thich an dau hu chien'],
  },
  {
    id: 'curated-tieng-trung',
    hanzi: '汉语',
    pinyin: 'Hànyǔ',
    meaningVi: 'tiếng Trung / Hán ngữ',
    aliasesVi: ['tieng trung'],
  },
  {
    id: 'curated-hoc-sinh',
    hanzi: '学生',
    pinyin: 'xuésheng',
    meaningVi: 'học sinh',
    aliasesVi: ['hoc sinh'],
  },
  {
    id: 'curated-truong-hoc',
    hanzi: '学校',
    pinyin: 'xuéxiào',
    meaningVi: 'trường học',
    aliasesVi: ['truong hoc'],
  },
  {
    id: 'curated-ni-hao',
    hanzi: '你好',
    pinyin: 'nǐ hǎo',
    meaningVi: 'xin chào',
    aliasesVi: ['xin chao'],
  },
]

const requiredGrammarIds = [
  'curated-grammar-wo-jiao-name',
  'curated-grammar-a-shi-b',
  'curated-grammar-ma-question',
  'curated-grammar-xihuan-object',
  'curated-grammar-zai-place',
  'curated-grammar-you-possession',
  'curated-grammar-de-possession',
]

function fail(message) {
  console.error(`VALIDATION_FAIL: ${message}`)
  process.exitCode = 1
}

function assert(condition, message) {
  if (!condition) fail(message)
}

const curated = getCuratedVocabulary()
const grammar = getCuratedGrammar()
const entriesById = new Map(curated.map((entry) => [entry.id, entry]))
const aliases = new Map()

for (const entry of curated) {
  assert(entry.hanzi && String(entry.hanzi).trim(), `${entry.id}: missing hanzi`)
  assert(entry.pinyin && String(entry.pinyin).trim(), `${entry.id}: missing pinyin`)
  if (entry.meaningVi || entry.aliasesVi?.length || entry.keywordsVi?.length) {
    assert(entry.meaningVi && String(entry.meaningVi).trim(), `${entry.id}: learner-facing entry missing meaningVi`)
  }
  if (entry.aliasesVi?.length) {
    for (const alias of entry.aliasesVi) {
      const key = normalizePandaText(alias)
      if (!key) continue
      const existing = aliases.get(key)
      assert(!existing || existing === entry.id, `${entry.id}: duplicate alias conflict for ${alias}`)
      aliases.set(key, entry.id)
    }
  }
  assert(entry.source === 'manual_curated', `${entry.id}: missing manual_curated source`)
  assert(Array.isArray(entry.aliasesVi), `${entry.id}: aliasesVi must be an array`)
  assert(Array.isArray(entry.aliasesNoTone), `${entry.id}: aliasesNoTone must be an array`)
}

for (const expected of requiredVocabulary) {
  const entry = entriesById.get(expected.id)
  assert(entry, `${expected.id}: curated entry missing`)
  assert(entry.hanzi === expected.hanzi, `${expected.id}: hanzi mismatch`)
  assert(entry.pinyin === expected.pinyin, `${expected.id}: pinyin mismatch`)
  assert(entry.meaningVi === expected.meaningVi, `${expected.id}: meaningVi mismatch`)
  assert(Array.isArray(entry.aliasesVi), `${expected.id}: aliasesVi must be array`)
  assert(entry.aliasesVi.some((alias) => expected.aliasesVi.includes(alias)), `${expected.id}: expected alias missing`)
}

for (const id of requiredGrammarIds) {
  assert(grammar.some((pattern) => pattern.id === id), `${id}: curated grammar entry missing`)
}

console.log(`Offline Panda validation passed: ${curated.length} curated vocabulary entries and ${grammar.length} curated grammar patterns.`)
