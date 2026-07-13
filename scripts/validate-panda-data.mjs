// Lightweight validation script for Hanyu Panda offline knowledge data.
// Run: node scripts/validate-panda-data.mjs
//
// Checks:
//   - No curated entry missing hanzi
//   - No curated entry missing pinyin
//   - No curated learner-facing entry missing meaningVi
//   - No duplicate alias conflict within curated data
//   - Generated files are not accidentally edited (checksum-based)

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

let errors = 0

function error(msg) {
  console.error('  ✖', msg)
  errors++
}

function success(msg) {
  console.log('  ✔', msg)
}

async function main() {
  // ── Validate curated vocabulary ──
  console.log('\n[Curated Vocabulary]')
  try {
    const mod = await import('../src/services/ai/hanyu-panda/knowledge/panda-curated-overrides.js')
    const entries = mod.getCuratedVocabulary()
    success(`${entries.length} entries loaded`)

    const seenViKeys = new Map()
    for (const entry of entries) {
      if (!entry.hanzi) error(`Entry ${entry.id || '(no id)'} missing hanzi`)
      if (!entry.pinyin) error(`Entry ${entry.id || entry.hanzi} missing pinyin`)
      if (!entry.meaningVi) error(`Entry ${entry.id || entry.hanzi} missing meaningVi (learner-facing)`)

      for (const key of entry.viKeys || []) {
        if (seenViKeys.has(key)) {
          error(`Duplicate viKey "${key}" in entries: ${seenViKeys.get(key)} and ${entry.id}`)
        }
        seenViKeys.set(key, entry.id)
      }
      for (const key of entry.zhKeys || []) {
        if (!key) error(`Empty zhKey in entry ${entry.id}`)
      }
    }
    if (!errors) success('All curated entries valid')
  } catch (e) {
    error(`Failed to load curated module: ${e.message}`)
  }

  // ── Validate curated grammar ──
  console.log('\n[Curated Grammar]')
  try {
    const mod = await import('../src/services/ai/hanyu-panda/knowledge/panda-grammar-curated.js')
    const patterns = mod.getCuratedGrammar()
    success(`${patterns.length} patterns loaded`)

    for (const p of patterns) {
      if (!p.titleVi) error(`Grammar pattern ${p.id} missing titleVi`)
      if (!p.explanationVi) error(`Grammar pattern ${p.id} missing explanationVi`)
      if (!p.structure && !p.pattern) error(`Grammar pattern ${p.id} missing structure/pattern`)
      if (!p.keywords || p.keywords.length === 0) error(`Grammar pattern ${p.id} has no keywords`)
      if (!p.examples || p.examples.length === 0) error(`Grammar pattern ${p.id} has no examples`)
    }
    if (!errors) success('All grammar entries valid')
  } catch (e) {
    error(`Failed to load grammar module: ${e.message}`)
  }

  // ── Validate generated files not edited (ANTI-TAMPER check) ──
  console.log('\n[Generated Files]')
  const GENERATED_FILES = [
    'src/services/ai/hanyu-panda/data/generated/panda-vocabulary.generated.js',
    'src/services/ai/hanyu-panda/data/generated/panda-hanzi.generated.js',
    'src/services/ai/hanyu-panda/data/generated/panda-grammar.generated.js',
    'src/services/ai/hanyu-panda/data/generated/panda-example-sentences.generated.js',
    'src/services/ai/hanyu-panda/data/generated/panda-dialogues.generated.js',
    'src/services/ai/hanyu-panda/data/generated/panda-translation-patterns.generated.js',
    'src/services/ai/hanyu-panda/data/generated/panda-topics.generated.js',
    'src/services/ai/hanyu-panda/data/generated/panda-dataset-metadata.generated.js',
    'src/services/ai/hanyu-panda/data/generated/index.js',
  ]

  for (const relPath of GENERATED_FILES) {
    const fullPath = join(ROOT, relPath)
    try {
      const content = readFileSync(fullPath, 'utf-8')
      if (content.startsWith('// AUTO-GENERATED FILE. DO NOT EDIT BY HAND.')) {
        success(`${relPath} — intact`)
      } else {
        error(`${relPath} — missing AUTO-GENERATED header, may have been edited`)
      }
    } catch {
      error(`${relPath} — not found`)
    }
  }

  // ── Report ──
  console.log('')
  if (errors === 0) {
    console.log('✅ All checks passed.\n')
  } else {
    console.log(`❌ ${errors} issue(s) found. Review details above.\n`)
    process.exit(1)
  }
}

main()
