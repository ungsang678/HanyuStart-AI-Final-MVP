import { existsSync, readFileSync } from 'node:fs'

const requiredFiles = [
  'src/services/rtdb/image-library-service.js',
  'src/services/rtdb/avatar-service.js',
  'src/services/rtdb/media-utils.js',
  'src/services/firestore/image-usage-service.js',
  'src/services/firestore/admin-content-utils.js',
  'src/services/firestore/learning-normalizers.js',
  'src/composables/useRuntimeImage.js',
  'src/components/image/SmartImage.vue',
  'src/components/image/ImagePicker.vue',
  'src/components/image/ImageUploader.vue',
  'src/views/admin/AdminImagesView.vue',
  'src/views/admin/AdminImageUploadView.vue',
  'scripts/migrate-runtime-avatars.mjs',
  'tests/rtdb-image-avatar.rules.test.mjs',
  'database.rules.json',
  'firestore.rules',
]

const failures = []

function read(file) {
  return existsSync(file) ? readFileSync(file, 'utf8') : ''
}

for (const file of requiredFiles) {
  if (!existsSync(file)) failures.push(`${file} is missing.`)
}

const avatarService = read('src/services/rtdb/avatar-service.js')
const imageLibraryService = read('src/services/rtdb/image-library-service.js')
const mediaUtils = read('src/services/rtdb/media-utils.js')
const runtimeImageComposable = read('src/composables/useRuntimeImage.js')
const smartImage = read('src/components/image/SmartImage.vue')
const adminContentUtils = read('src/services/firestore/admin-content-utils.js')
const learningNormalizers = read('src/services/firestore/learning-normalizers.js')
const imageUsageService = read('src/services/firestore/image-usage-service.js')
const databaseRules = read('database.rules.json')
const firestoreRules = read('firestore.rules')
const firebaseJson = read('firebase.json')

if (avatarService.includes('uploadRuntimeImage')) {
  failures.push('avatar-service.js still uploads avatars into runtimeImages.')
}
for (const expected of [
  "const USER_AVATARS_PATH = 'userAvatars'",
  'uploadUserAvatar',
  'getUserAvatarVariant',
  'deleteUserAvatar',
]) {
  if (!avatarService.includes(expected)) failures.push(`avatar-service.js is missing ${expected}.`)
}

for (const expected of [
  'generateCmsImageVariants',
  'assertCmsImageMeta',
  'isLegacyAvatarMeta',
  'buildAtomicImageUpdates',
]) {
  if (!imageLibraryService.includes(expected)) {
    failures.push(`image-library-service.js is missing ${expected}.`)
  }
}

if (!mediaUtils.includes('generateAvatarVariants')) {
  failures.push('media-utils.js does not generate avatar-specific variants.')
}
if (!mediaUtils.includes("PROFILE: 'profile'")) {
  failures.push('media-utils.js is missing the profile avatar variant.')
}

for (const expected of ['rtdb', 'avatar', 'useRuntimeImage']) {
  if (!smartImage.includes(expected)) failures.push(`SmartImage is missing ${expected} support.`)
}
if (!runtimeImageComposable.includes('getAvatarVariantFromSource')) {
  failures.push('useRuntimeImage.js does not resolve userAvatars separately.')
}
if (!runtimeImageComposable.includes('avatar:')) {
  failures.push('useRuntimeImage.js cache key does not separate avatar scope.')
}

if (adminContentUtils.includes("source?.type === 'avatar'")) {
  failures.push('CMS write normalizer still accepts avatar sources.')
}
if (learningNormalizers.includes("'static', 'rtdb', 'avatar', 'none'")) {
  failures.push('Learning normalizer still treats avatar as valid CMS content.')
}
if (imageUsageService.includes('getUserAvatarUsages')) {
  failures.push('CMS image usage scanner still includes user avatars.')
}

for (const expected of [
  '"userAvatars"',
  "auth.uid === $uid",
  "auth.token.status === null || auth.token.status === 'active'",
  "newData.child('meta/ownerUid').val() === data.child('meta/ownerUid').val()",
]) {
  if (!databaseRules.includes(expected)) failures.push(`database.rules.json is missing ${expected}.`)
}
if (!databaseRules.includes('"runtimeImages"')) {
  failures.push('database.rules.json is missing runtimeImages rules.')
}

for (const expected of [
  'isValidUserAvatarSource',
  'source.ownerUid == uid',
  "source.variant in ['thumb', 'profile']",
]) {
  if (!firestoreRules.includes(expected)) failures.push(`firestore.rules is missing ${expected}.`)
}

if (!firebaseJson.includes('"database"')) failures.push('firebase.json does not declare database rules.')
if (!firebaseJson.includes('"emulators"')) failures.push('firebase.json does not configure local emulators.')

const allSource = requiredFiles
  .filter((file) => file.startsWith('src/') && existsSync(file))
  .map((file) => read(file))
  .join('\n')

if (allSource.includes('firebase/storage')) failures.push('Firebase Storage import found in Phase 5A source.')
if (/setDoc\([^)]*dataUrl|addDoc\([^)]*dataUrl/s.test(allSource)) {
  failures.push('Firestore dataUrl write pattern found.')
}

if (failures.length > 0) {
  console.error('Phase 5A source check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('Phase 5A source check passed: CMS images and user avatars are separated.')
