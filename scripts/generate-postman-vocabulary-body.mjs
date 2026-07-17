import {
  __test__ as providerTest,
} from '../src/services/ai/hanyu-panda/providers/ai-vocabulary-provider.js'

import {
  VOCABULARY_VALIDATOR_VERSION,
} from '../src/services/ai/hanyu-panda/panda-vocabulary-validation.js'

const rawQuery = process.argv.slice(2).join(' ').trim()

if (!rawQuery) {
  console.error('Thiếu từ cần tra.')
  process.exit(1)
}

const requestId = [
  'postman',
  Date.now().toString(36),
  Math.random().toString(36).slice(2, 10),
].join('_')

const body = {
  type: 'vocabulary_lookup',
  query: providerTest.buildCanonicalQuery(rawQuery),
  validationVersion: VOCABULARY_VALIDATOR_VERSION,
  requestId,
}

process.stdout.write(JSON.stringify(body, null, 2))
