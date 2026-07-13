import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()

const filesToRead = [
  'firebase.json',
  'firestore.rules',
  'firestore.indexes.json',
  'package.json',
  'src/services/firestore/ai-vocabulary-draft-service.js',
  'src/views/admin/AdminAiDraftsView.vue',
  'src/services/ai/hanyu-panda/logging/panda-usage-service.js',
  'src/services/ai/hanyu-panda/panda-router-service.js',
  'src/views/admin/AdminAiUsageView.vue',
  'src/views/admin/AdminDashboardView.vue',
]

function read(file) {
  const full = path.join(root, file)
  if (!fs.existsSync(full)) return null
  return fs.readFileSync(full, 'utf8')
}

function has(text, pattern) {
  return Boolean(text && pattern.test(text))
}

function print(title) {
  console.log('\n' + '='.repeat(80))
  console.log(title)
  console.log('='.repeat(80))
}

function pass(msg) {
  console.log('PASS:', msg)
}

function fail(msg) {
  console.log('FAIL:', msg)
}

function warn(msg) {
  console.log('WARN:', msg)
}

function info(msg) {
  console.log('INFO:', msg)
}

const firebaseJson = read('firebase.json')
const rules = read('firestore.rules')
const indexesRaw = read('firestore.indexes.json')
const draftService = read('src/services/firestore/ai-vocabulary-draft-service.js')
const draftView = read('src/views/admin/AdminAiDraftsView.vue')
const usageService = read('src/services/ai/hanyu-panda/logging/panda-usage-service.js')
const routerService = read('src/services/ai/hanyu-panda/panda-router-service.js')
const usageView = read('src/views/admin/AdminAiUsageView.vue')
const dashboardView = read('src/views/admin/AdminDashboardView.vue')

print('1. File existence')

for (const file of filesToRead) {
  if (read(file) !== null) pass(`${file} exists`)
  else warn(`${file} missing`)
}

print('2. firebase.json / firestore.indexes.json')

if (!firebaseJson) {
  fail('firebase.json missing')
} else {
  if (/"indexes"\s*:\s*"firestore\.indexes\.json"/.test(firebaseJson)) {
    pass('firebase.json references firestore.indexes.json')
  } else {
    fail('firebase.json does not reference firestore.indexes.json')
  }

  if (/"rules"\s*:\s*"firestore\.rules"/.test(firebaseJson)) {
    pass('firebase.json references firestore.rules')
  } else {
    fail('firebase.json does not reference firestore.rules')
  }
}

let indexes = null
if (!indexesRaw) {
  fail('firestore.indexes.json missing')
} else {
  try {
    indexes = JSON.parse(indexesRaw)
    pass('firestore.indexes.json is valid JSON')
  } catch (error) {
    fail(`firestore.indexes.json invalid JSON: ${error.message}`)
  }
}

function indexExists(collectionGroup, requiredFields) {
  if (!indexes?.indexes) return false

  return indexes.indexes.some((idx) => {
    if (idx.collectionGroup !== collectionGroup) return false
    const fields = idx.fields || []

    return requiredFields.every((required) => {
      return fields.some((field) => {
        return field.fieldPath === required.fieldPath
          && field.order === required.order
      })
    })
  })
}

if (indexes) {
  const draftPendingIndex = indexExists('aiVocabularyDrafts', [
    { fieldPath: 'reviewStatus', order: 'ASCENDING' },
    { fieldPath: 'createdAt', order: 'DESCENDING' },
  ])

  const draftCacheIndex = indexExists('aiVocabularyDrafts', [
    { fieldPath: 'normalizedQuery', order: 'ASCENDING' },
    { fieldPath: 'reviewStatus', order: 'ASCENDING' },
    { fieldPath: 'createdAt', order: 'DESCENDING' },
  ])

  const usageLogsIndex = indexExists('aiUsageLogs', [
    { fieldPath: 'createdAt', order: 'DESCENDING' },
  ])

  const dailyUsageIndexByUpdatedAt = indexExists('aiDailyUsage', [
    { fieldPath: 'dateKey', order: 'ASCENDING' },
    { fieldPath: 'updatedAt', order: 'DESCENDING' },
  ])

  const dailyUsageIndexByCreatedAt = indexExists('aiDailyUsage', [
    { fieldPath: 'dateKey', order: 'ASCENDING' },
    { fieldPath: 'createdAt', order: 'DESCENDING' },
  ])

  if (draftPendingIndex) pass('Index exists: aiVocabularyDrafts reviewStatus ASC + createdAt DESC')
  else fail('Missing likely index: aiVocabularyDrafts reviewStatus ASC + createdAt DESC')

  if (draftCacheIndex) pass('Index exists: aiVocabularyDrafts normalizedQuery ASC + reviewStatus ASC + createdAt DESC')
  else fail('Missing likely index: aiVocabularyDrafts normalizedQuery ASC + reviewStatus ASC + createdAt DESC')

  if (usageLogsIndex) pass('Index exists: aiUsageLogs createdAt DESC')
  else fail('Missing likely index: collectionGroup aiUsageLogs createdAt DESC')

  if (dailyUsageIndexByUpdatedAt || dailyUsageIndexByCreatedAt) {
    pass('Index exists: aiDailyUsage dateKey ASC + updatedAt/createdAt DESC')
  } else {
    warn('Missing possible index: collectionGroup aiDailyUsage dateKey ASC + updatedAt/createdAt DESC')
  }
}

print('3. firestore.rules')

if (!rules) {
  fail('firestore.rules missing')
} else {
  if (/match\s+\/aiVocabularyDrafts\/\{draftId\}/.test(rules)) {
    pass('Rules contain match /aiVocabularyDrafts/{draftId}')
  } else {
    fail('Rules missing match /aiVocabularyDrafts/{draftId}')
  }

  if (/match\s+\/\{path=\*\*\}\/aiUsageLogs\/\{logId\}/.test(rules)) {
    pass('Rules contain collectionGroup read block for aiUsageLogs')
  } else {
    fail('Rules missing collectionGroup block for aiUsageLogs')
  }

  if (/match\s+\/\{path=\*\*\}\/aiDailyUsage\/\{dateKey\}/.test(rules)) {
    pass('Rules contain collectionGroup read block for aiDailyUsage')
  } else {
    fail('Rules missing collectionGroup block for aiDailyUsage')
  }

  if (/match\s+\/users\/\{uid\}\/aiUsageLogs\/\{logId\}/.test(rules)) {
    pass('Rules contain users/{uid}/aiUsageLogs/{logId}')
  } else {
    fail('Rules missing users/{uid}/aiUsageLogs/{logId}')
  }

  if (/match\s+\/users\/\{uid\}\/aiDailyUsage\/\{dateKey\}/.test(rules)) {
    pass('Rules contain users/{uid}/aiDailyUsage/{dailyUsageId}')
  } else {
    fail('Rules missing users/{uid}/aiDailyUsage/{dailyUsageId}')
  }

  if (/allow\s+read,\s*write\s*:\s*if\s+true/.test(rules)) {
    fail('Unsafe rule found: allow read, write: if true')
  } else {
    pass('No broad allow read, write: if true detected')
  }
}

print('4. AI Vocabulary Draft query diagnosis')

const draftText = [draftService, draftView].filter(Boolean).join('\n')

if (!draftText) {
  warn('Could not inspect draft service/view')
} else {
  if (/reviewStatus/.test(draftText) && /createdAt/.test(draftText) && /orderBy/.test(draftText)) {
    info('Draft page/service likely queries reviewStatus + orderBy createdAt')
    info('Required index likely: aiVocabularyDrafts reviewStatus ASC + createdAt DESC')
  }

  if (/normalizedQuery/.test(draftText) && /reviewStatus/.test(draftText) && /createdAt/.test(draftText)) {
    info('Draft cache lookup likely queries normalizedQuery + reviewStatus + orderBy createdAt')
    info('Required index likely: aiVocabularyDrafts normalizedQuery ASC + reviewStatus ASC + createdAt DESC')
  }

  if (/createdBy/.test(draftText) || /aiProvider/.test(draftText)) {
    warn('Draft query/view references createdBy/aiProvider. If used in where + orderBy, extra index may be needed.')
  }
}

print('5. Hanyu Panda usage logging diagnosis')

if (!usageService) {
  fail('panda-usage-service.js missing')
} else {
  if (/skippedRemote\s*:\s*true/.test(usageService)) {
    fail('panda-usage-service.js still contains skippedRemote:true. Remote usage may not be written.')
  } else {
    pass('No hardcoded skippedRemote:true found')
  }

  if (/addDoc|setDoc|updateDoc|writeBatch|runTransaction|increment/.test(usageService)) {
    pass('Usage service appears to write to Firestore')
  } else {
    fail('Usage service does not appear to write to Firestore')
  }

  if (/aiUsageLogs/.test(usageService)) {
    pass('Usage service references aiUsageLogs')
  } else {
    fail('Usage service does not reference aiUsageLogs')
  }

  if (/aiDailyUsage/.test(usageService)) {
    pass('Usage service references aiDailyUsage')
  } else {
    fail('Usage service does not reference aiDailyUsage')
  }

  if (/externalAiUsed/.test(usageService)) {
    pass('Usage service supports externalAiUsed')
  } else {
    warn('Usage service may not support externalAiUsed')
  }
}

print('6. Admin AI usage query diagnosis')

const adminUsageText = [usageView, dashboardView].filter(Boolean).join('\n')

if (!adminUsageText) {
  warn('Could not inspect admin usage/dashboard view')
} else {
  if (/collectionGroup/.test(adminUsageText) && /aiUsageLogs/.test(adminUsageText)) {
    info('Admin usage page/dashboard uses collectionGroup aiUsageLogs')
  }

  if (/collectionGroup/.test(adminUsageText) && /aiDailyUsage/.test(adminUsageText)) {
    info('Admin usage page/dashboard uses collectionGroup aiDailyUsage')
  }

  if (/orderBy\(['"]createdAt['"]\s*,\s*['"]desc['"]\)/.test(adminUsageText)) {
    info('Admin usage likely needs aiUsageLogs createdAt DESC index')
  }

  if (/where\(['"]dateKey['"]/.test(adminUsageText)) {
    info('Admin usage filters aiDailyUsage by dateKey')
  }
}

print('7. Hanyu Panda flow diagnosis')

if (!routerService) {
  warn('panda-router-service.js missing')
} else {
  if (/logPandaUsage/.test(routerService)) pass('Router calls logPandaUsage')
  else fail('Router does not call logPandaUsage')

  if (/geminiUsed/.test(routerService)) warn('Router still references geminiUsed compatibility field')
  if (/externalAiUsed/.test(routerService)) pass('Router supports externalAiUsed')
  else warn('Router may not pass externalAiUsed to usage logging')
}

print('8. Recommended next action')

console.log(`
If FAIL says missing index:
  1. Update firestore.indexes.json.
  2. Run: firebase deploy --only firestore:indexes
  3. Wait until Firebase finishes building indexes.

If FAIL says rules missing:
  1. Update firestore.rules.
  2. Run: firebase deploy --only firestore:rules

If FAIL says usage service skippedRemote or no Firestore writes:
  1. Implement remote logging in panda-usage-service.js.
  2. Use Hanyu Panda once as logged-in user.
  3. Reopen /admin/ai-usage.

If index/rules are fixed but UI still shows 0:
  That means there is no remote usage data yet, or the admin query reads different fields than the logger writes.
`)
