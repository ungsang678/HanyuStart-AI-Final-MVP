export { seedLearningData } from './seed-learning-data.mjs'

import { pathToFileURL } from 'node:url'

import { handleSeedScriptError } from './firebase-admin-init.mjs'
import { seedLearningData } from './seed-learning-data.mjs'

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedLearningData().catch(handleSeedScriptError)
}
