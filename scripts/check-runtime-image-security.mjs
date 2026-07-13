import { existsSync, readFileSync } from 'node:fs'

const failures = []

function read(file) {
  if (!existsSync(file)) {
    failures.push(`${file} is missing.`)
    return ''
  }
  return readFileSync(file, 'utf8')
}

function readJson(file) {
  const content = read(file)
  if (!content) return {}
  try {
    return JSON.parse(content)
  } catch (error) {
    failures.push(`${file} is not valid JSON: ${error.message}`)
    return {}
  }
}

function assert(condition, message) {
  if (!condition) failures.push(message)
}

function includes(value, fragment) {
  return String(value || '').includes(fragment)
}

const databaseRules = readJson('database.rules.json')
const runtimeImagesRules = databaseRules.rules?.runtimeImages || {}
const runtimeImageRules = runtimeImagesRules.$imageId || {}
const runtimeWrite = runtimeImageRules['.write'] || ''
const runtimeRead = runtimeImageRules['.read'] || ''
const runtimeMeta = runtimeImageRules.meta || {}
const runtimeMetaVariants = runtimeMeta.variants || {}
const runtimeVariants = runtimeImageRules.variants || {}
const userAvatarRules = databaseRules.rules?.userAvatars?.$uid?.$avatarId || {}
const userAvatarWrite = userAvatarRules['.write'] || ''
const userAvatarMeta = userAvatarRules.meta || {}
const userAvatarMetaVariants = userAvatarMeta.variants || {}
const userAvatarVariants = userAvatarRules.variants || {}

assert(runtimeImagesRules['.write'] === false, 'runtimeImages parent writes must be denied.')
assert(includes(runtimeImagesRules['.read'], "auth.token.role === 'admin'"), 'runtimeImages parent read must be admin scoped.')
assert(includes(runtimeImagesRules['.read'], "auth.token.status === 'active'"), 'runtimeImages parent read must require active admin.')

for (const fragment of [
  'auth != null',
  "auth.token.role === 'admin'",
  "auth.token.status === 'active'",
  '!data.exists() && newData.exists()',
  'data.exists() && newData.exists()',
  'data.exists() && !newData.exists()',
  "newData.child('meta/id').val() === $imageId",
  "newData.child('meta/ownerUid').val() === auth.uid",
  "newData.child('meta/ownerRole').val() === 'admin'",
  "newData.child('meta/usage').val().matches(/^(library|topic|lesson_cover|inline|question|banner|static_preset)$/)",
  "newData.child('meta/ownerUid').val() === data.child('meta/ownerUid').val()",
  "newData.child('meta/ownerRole').val() === data.child('meta/ownerRole').val()",
  "newData.child('meta/usage').val() === data.child('meta/usage').val()",
  "newData.child('meta/createdAt').val() === data.child('meta/createdAt').val()",
]) {
  assert(includes(runtimeWrite, fragment), `runtimeImages/{imageId}.write is missing ${fragment}`)
}

assert(includes(runtimeRead, "data.child('meta/ownerRole').val() === 'admin'"), 'runtimeImages child read must expose only admin-owned CMS images publicly.')
assert(includes(runtimeRead, "data.child('meta/usage').val() !== 'avatar'"), 'runtimeImages child read must not expose avatar records as CMS images.')
assert(runtimeImageRules.$other?.['.validate'] === false, 'runtimeImages/{imageId} must deny unknown top-level children.')
assert(runtimeMeta.$other?.['.validate'] === false, 'runtimeImages meta must deny unknown fields.')
assert(runtimeVariants.$other?.['.validate'] === false, 'runtimeImages variants must deny unknown variants.')
assert(runtimeMeta.ownerRole?.['.validate'] === "newData.val() === 'admin'", 'runtime image ownerRole must be fixed to admin.')
assert(includes(runtimeMeta.usage?.['.validate'], 'library|topic|lesson_cover|inline|question|banner|static_preset'), 'runtime image usage must allow only CMS usages.')
assert(!includes(runtimeMeta.usage?.['.validate'], 'avatar|'), 'runtime image usage must not include avatar.')

for (const [variantName, expectedPath] of Object.entries({
  thumb: "'runtimeImages/' + $imageId + '/variants/thumb'",
  card: "'runtimeImages/' + $imageId + '/variants/card'",
  originalSmall: "'runtimeImages/' + $imageId + '/variants/originalSmall'",
})) {
  assert(includes(runtimeMetaVariants[variantName]?.dataPath?.['.validate'], expectedPath), `runtime image ${variantName} summary path must be bound.`)
  assert(includes(runtimeVariants[variantName]?.dataUrl?.['.validate'], 'data:image'), `runtime image ${variantName} dataUrl must require image data URL.`)
  assert(runtimeMetaVariants[variantName]?.$other?.['.validate'] === false, `runtime image ${variantName} summary must deny unknown fields.`)
  assert(runtimeVariants[variantName]?.$other?.['.validate'] === false, `runtime image ${variantName} data must deny unknown fields.`)
}

for (const fragment of [
  'auth.uid === $uid',
  "auth.token.status === 'active'",
  "newData.child('meta/ownerUid').val() === auth.uid",
  "newData.child('meta/id').val() === $avatarId",
  "newData.child('meta/status').val() === 'active'",
  "newData.child('meta/ownerUid').val() === data.child('meta/ownerUid').val()",
  "newData.child('meta/createdAt').val() === data.child('meta/createdAt').val()",
]) {
  assert(includes(userAvatarWrite, fragment), `userAvatars/{uid}/{avatarId}.write is missing ${fragment}`)
}

assert(userAvatarMeta.$other?.['.validate'] === false, 'user avatar meta must deny unknown fields.')
assert(userAvatarVariants.$other?.['.validate'] === false, 'user avatar variants must deny unknown variants.')
for (const [variantName, expectedPath] of Object.entries({
  thumb: "'userAvatars/' + $uid + '/' + $avatarId + '/variants/thumb'",
  profile: "'userAvatars/' + $uid + '/' + $avatarId + '/variants/profile'",
})) {
  assert(includes(userAvatarMetaVariants[variantName]?.dataPath?.['.validate'], expectedPath), `user avatar ${variantName} summary path must be bound.`)
  assert(includes(userAvatarVariants[variantName]?.dataUrl?.['.validate'], 'data:image'), `user avatar ${variantName} dataUrl must require image data URL.`)
}

const imageService = read('src/services/rtdb/image-library-service.js')
const avatarService = read('src/services/rtdb/avatar-service.js')
const imageLibraryStore = read('src/stores/image-library.store.js')
const rulesTest = read('tests/rtdb-image-avatar.rules.test.mjs')

assert(!/export\s+async\s+function\s+uploadRuntimeImage\b/.test(imageService), 'image-library-service.js must not export old uploadRuntimeImage API.')
assert(includes(imageService, 'firebaseAuth.currentUser?.uid'), 'image-library-service.js must derive CMS ownerUid from Firebase Auth.')
assert(includes(imageService, 'uploadAdminRuntimeImage'), 'image-library-service.js must export uploadAdminRuntimeImage.')
assert(includes(imageService, 'deleteRuntimeImage'), 'image-library-service.js must export deleteRuntimeImage.')
assert(includes(imageLibraryStore, 'uploadAdminRuntimeImage'), 'image-library.store.js must use uploadAdminRuntimeImage.')
assert(includes(imageLibraryStore, 'deleteRuntimeImage'), 'image-library.store.js must use deleteRuntimeImage.')
assert(includes(avatarService, "const USER_AVATARS_PATH = 'userAvatars'"), 'avatar-service.js must write avatars under userAvatars.')
assert(!includes(avatarService, 'uploadRuntimeImage'), 'avatar-service.js must not store avatars in runtimeImages.')
assert(includes(rulesTest, 'FIREBASE_DATABASE_EMULATOR_HOST'), 'RTDB Emulator rules test must require the real database emulator.')
assert(includes(rulesTest, 'databaseAuthVariableOverride'), 'RTDB Emulator rules test must simulate authenticated rule contexts.')
assert(includes(rulesTest, 'expectFails'), 'RTDB Emulator rules test must include negative assertions.')
assert(includes(rulesTest, 'userAvatars/user-2'), 'RTDB Emulator rules test must cover cross-user avatar denial.')

if (failures.length > 0) {
  console.error('Runtime image security source check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('Runtime image security source check passed.')
