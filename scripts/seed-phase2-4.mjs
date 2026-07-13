import { pathToFileURL } from 'node:url'

import { handleSeedScriptError } from './firebase-admin-init.mjs'
import { seedDemoAccounts } from './seed-demo-accounts.mjs'
import { seedLearningData } from './seed-learning-data.mjs'
import { seedNotifications } from './seed-notifications.mjs'

export async function seedPhase2To4() {
  console.log('This will create/update demo Firebase Auth users and Firestore seed data in project hanyustart-ai.')
  console.log('No destructive deletes are performed.')

  await seedDemoAccounts()
  await seedLearningData()
  await seedNotifications()

  console.log('Phase 2-4 seed completed.')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedPhase2To4().catch(handleSeedScriptError)
}
