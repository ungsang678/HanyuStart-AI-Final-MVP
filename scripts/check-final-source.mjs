import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const failures = []

function read(file) {
  return existsSync(file) ? readFileSync(file, 'utf8') : ''
}

function readJson(file) {
  return JSON.parse(read(file) || '{}')
}

function assert(condition, message) {
  if (!condition) failures.push(message)
}

function listFiles(dir, results = []) {
  if (!existsSync(dir)) return results

  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      listFiles(fullPath, results)
    } else {
      results.push(fullPath)
    }
  }

  return results
}

const requiredFiles = [
  'src/services/firebase/app-check-service.js',
  'src/services/ai/firebase-ai-service.js',
  'src/services/ai/prompt-builder.js',
  'src/services/ai/ai-usage-service.js',
  'src/services/firestore/admin-dashboard-service.js',
  'src/services/rtdb/image-library-service.js',
  'src/stores/ai-tutor.store.js',
  'src/composables/useAiTutor.js',
  'src/composables/useClientPagination.js',
  'src/components/ai/AiMessageBubble.vue',
  'src/components/ai/AiStructuredAnswer.vue',
  'src/components/admin/AdminPagination.vue',
  'src/views/app/AiTutorView.vue',
  'src/views/admin/AdminDashboardView.vue',
  'src/views/admin/AdminAiUsageView.vue',
  'src/views/admin/AdminImagesView.vue',
  'src/views/admin/AdminLessonsView.vue',
  'src/views/admin/AdminTopicsView.vue',
  'src/views/admin/AdminUsersView.vue',
  'firestore.indexes.json',
  'database.rules.json',
  'firestore.rules',
]

for (const file of requiredFiles) {
  assert(existsSync(file), `${file} is missing.`)
}

const envExample = read('.env.example')
assert(
  envExample.includes('VITE_FIREBASE_APPCHECK_SITE_KEY='),
  '.env.example is missing VITE_FIREBASE_APPCHECK_SITE_KEY.',
)

const appCheckService = read('src/services/firebase/app-check-service.js')
assert(appCheckService.includes('initializeAppCheck'), 'App Check service does not initialize App Check.')
assert(appCheckService.includes('ReCaptchaEnterpriseProvider'), 'App Check service does not use ReCaptchaEnterpriseProvider.')

const firebaseApp = read('src/services/firebase/firebase-app.js')
assert(firebaseApp.includes('initializeFirebaseAppCheck'), 'firebase-app.js does not initialize App Check.')

const promptBuilder = read('src/services/ai/prompt-builder.js')
assert(promptBuilder.includes('parseStructuredAiAnswer'), 'prompt-builder.js does not expose structured AI parsing.')
assert(promptBuilder.includes('BẮT BUỘC chỉ trả về JSON hợp lệ'), 'AI Tutor prompt does not require JSON-only output.')
assert(promptBuilder.includes('containsVietnameseInHanzi'), 'AI Tutor prompt builder does not guard Hanzi fields.')

const firebaseAiService = read('src/services/ai/firebase-ai-service.js')
assert(firebaseAiService.includes('parseStructuredAiAnswer'), 'firebase-ai-service.js does not parse structured AI answers.')
assert(firebaseAiService.includes('answer: parsedAnswer.answer'), 'firebase-ai-service.js does not return parsed structured answers.')

const aiTutorStore = read('src/stores/ai-tutor.store.js')
assert(aiTutorStore.includes('requestPanda('), 'AI Tutor store is missing requestPanda runtime action.')
assert(aiTutorStore.includes('pandaFirestoreAdapter'), 'AI Tutor store is missing the Firestore runtime adapter.')
assert(aiTutorStore.includes('logPandaUsage'), 'AI Tutor store is missing Hanyu Panda telemetry wiring.')

const aiTutorView = read('src/views/app/AiTutorView.vue')
assert(!aiTutorView.includes('../../mocks/ai.mock'), 'AiTutorView still imports AI mock data.')
assert(aiTutorView.includes('PandaLookupPanel'), 'AiTutorView does not render PandaLookupPanel.')
assert(aiTutorView.includes('PandaResultCard'), 'AiTutorView does not render PandaResultCard.')
assert(aiTutorView.includes('PandaResultState'), 'AiTutorView does not render PandaResultState.')
assert(!aiTutorView.includes('<p>{{ message.content }}</p>'), 'AiTutorView still renders raw message.content inline.')
assert(!aiTutorView.includes('<h2>Gợi ý câu hỏi</h2>'), 'AiTutorView still renders the large suggestion card heading.')
assert(!aiTutorView.includes('sample-suggestion-card'), 'AiTutorView still renders the large suggestion card.')
assert(!aiTutorView.includes('provider thật'), 'AiTutorView still exposes provider debug text.')
assert(!aiTutorView.includes('chưa gửi dữ liệu đến provider'), 'AiTutorView still exposes mock provider text.')

const adminDashboard = read('src/views/admin/AdminDashboardView.vue')
assert(!adminDashboard.includes('../../mocks/admin.mock'), 'AdminDashboardView still imports admin mock data.')
assert(adminDashboard.includes('getAdminDashboardSummary'), 'AdminDashboardView does not load real dashboard data service.')

const adminUsers = read('src/views/admin/AdminUsersView.vue')
assert(!adminUsers.includes("row.role === 'admin' ? 'published'"), 'AdminUsersView still maps role to content status badge.')
assert(!adminUsers.includes("row.emailVerified ? 'success' : 'draft'"), 'AdminUsersView still maps email verification to content status badge.')

const adminAiUsage = read('src/views/admin/AdminAiUsageView.vue')
assert(adminAiUsage.includes('useClientPagination'), 'AdminAiUsageView is missing client pagination state.')
assert(adminAiUsage.includes('AdminMonitoringActivity'), 'AdminAiUsageView is missing the paginated activity panel.')

for (const file of [
  'src/views/admin/AdminImagesView.vue',
  'src/views/admin/AdminLessonsView.vue',
  'src/views/admin/AdminTopicsView.vue',
]) {
  const content = read(file)
  assert(content.includes('AdminPagination'), `${file} is missing AdminPagination.`)
  assert(content.includes('useClientPagination'), `${file} is missing useClientPagination.`)
}

const adminUsersView = read('src/views/admin/AdminUsersView.vue')
assert(adminUsersView.includes('AdminPagination'), 'AdminUsersView is missing AdminPagination.')
assert(
  adminUsersView.includes('cursorStack') && adminUsersView.includes('nextCursor'),
  'AdminUsersView is missing cursor-based server pagination.',
)

const firestoreIndexes = readJson('firestore.indexes.json')
const compositeIndexes = firestoreIndexes.indexes || []
const fieldOverrides = firestoreIndexes.fieldOverrides || []
assert(
  compositeIndexes.some((index) => (
    index.collectionGroup === 'aiUsageLogs'
    && index.queryScope === 'COLLECTION_GROUP'
    && index.fields?.some((field) => field.fieldPath === 'status')
    && index.fields?.some((field) => field.fieldPath === 'createdAt')
  )),
  'firestore.indexes.json is missing aiUsageLogs status+createdAt collection group index.',
)
assert(
  compositeIndexes.some((index) => (
    index.collectionGroup === 'aiUsageLogs'
    && index.queryScope === 'COLLECTION_GROUP'
    && index.fields?.some((field) => field.fieldPath === 'action')
    && index.fields?.some((field) => field.fieldPath === 'createdAt')
  )),
  'firestore.indexes.json is missing aiUsageLogs action+createdAt collection group index.',
)
assert(
  fieldOverrides.some((field) => field.collectionGroup === 'aiUsageLogs' && field.fieldPath === 'createdAt'),
  'firestore.indexes.json is missing aiUsageLogs createdAt collection group field override.',
)
assert(
  fieldOverrides.some((field) => field.collectionGroup === 'aiDailyUsage' && field.fieldPath === 'dateKey'),
  'firestore.indexes.json is missing aiDailyUsage dateKey collection group field override.',
)

const databaseRules = readJson('database.rules.json')
const runtimeImagesRules = databaseRules.rules?.runtimeImages || {}
const runtimeImageRules = runtimeImagesRules.$imageId || {}
assert(
  runtimeImagesRules['.read']?.includes("auth.token.role === 'admin'")
    && runtimeImagesRules['.read']?.includes("auth.token.status === 'active'"),
  'database.rules.json does not allow active admin to list runtimeImages.',
)
assert(
  runtimeImagesRules.$imageId?.['.read']?.includes("data.child('meta/status').val() === 'active'"),
  'database.rules.json no longer allows active runtime image reads at child level.',
)

assert(
  runtimeImagesRules['.write'] === false,
  'database.rules.json must deny broad runtimeImages parent writes.',
)
assert(
  runtimeImageRules['.write']?.includes("auth.token.role === 'admin'")
    && runtimeImageRules['.write']?.includes("auth.token.status === 'active'")
    && runtimeImageRules['.write']?.includes("newData.child('meta/ownerUid').val() === auth.uid"),
  'database.rules.json does not restrict runtimeImages/{imageId} writes to the active admin owner.',
)
const userAvatarRules = databaseRules.rules?.userAvatars?.$uid?.$avatarId || {}
assert(
  userAvatarRules['.write']?.includes('auth.uid === $uid')
    && userAvatarRules['.write']?.includes("auth.token.status === null || auth.token.status === 'active'"),
  'database.rules.json does not scope avatar writes to the owner while supporting users without custom claims.',
)
assert(
  userAvatarRules['.write']?.includes("newData.child('meta/ownerUid').val() === data.child('meta/ownerUid').val()"),
  'database.rules.json does not keep avatar ownership immutable on update.',
)

const avatarService = read('src/services/rtdb/avatar-service.js')
assert(!avatarService.includes('uploadRuntimeImage'), 'avatar-service.js still stores avatars in runtimeImages.')
assert(avatarService.includes("const USER_AVATARS_PATH = 'userAvatars'"), 'avatar-service.js is missing userAvatars path.')

const adminContentUtils = read('src/services/firestore/admin-content-utils.js')
const learningNormalizers = read('src/services/firestore/learning-normalizers.js')
const imageUsageService = read('src/services/firestore/image-usage-service.js')
assert(!adminContentUtils.includes("source?.type === 'avatar'"), 'CMS write normalizer still accepts avatar sources.')
assert(!learningNormalizers.includes("'static', 'rtdb', 'avatar', 'none'"), 'Learning normalizer still accepts avatar as CMS content.')
assert(!imageUsageService.includes('getUserAvatarUsages'), 'CMS usage scanner still includes user avatar references.')

const firestoreRules = read('firestore.rules')
for (const expected of [
  'aiDailyUsage',
  'aiUsageLogs',
  'validAiUsageLogCreate',
  'isActiveAdmin()',
  'isValidUserAvatarSource',
  'source.ownerUid == uid',
]) {
  assert(firestoreRules.includes(expected), `firestore.rules is missing ${expected}.`)
}

const adminSidebar = read('src/components/navigation/AdminSidebar.vue')
const layoutCss = read('src/styles/layout.css')
assert(adminSidebar.includes('route.path'), 'AdminSidebar active logic is not route-based.')
assert(!layoutCss.includes('.admin-sidebar__link.router-link-active'), 'Admin sidebar CSS still styles router-link-active prefix state.')

const allSource = listFiles('src')
  .filter((file) => /\.(js|vue|css)$/.test(file))
  .map((file) => read(file))
  .join('\n')

assert(!allSource.includes('firebase/storage'), 'Firebase Storage import found in src.')
assert(!/recaptcha[_-]?secret/i.test(allSource), 'reCAPTCHA secret-like string found in src.')
assert(!/AI Tutor đang dùng phản hồi mẫu|chưa gửi dữ liệu đến provider/i.test(allSource), 'Mock AI Tutor text found in learner source.')
assert(!/Phase 6 owns AI audio generation/i.test(aiTutorView), 'Learner AI view contains phase debug text.')

if (failures.length > 0) {
  console.error('Final source check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('Final source check passed.')
