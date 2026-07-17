import assert from 'node:assert/strict'
import fs from 'node:fs'

function read(path) {
  return fs.readFileSync(path, 'utf8')
}

const store = read('src/stores/ai-tutor.store.js')
assert.match(store, /collectionGroup,/)
assert.match(store, /PANDA_SOURCES\.OFFICIAL_FIRESTORE/)
assert.match(store, /PANDA_SOURCES\.BUNDLED_KNOWLEDGE/)
assert.doesNotMatch(
  store.match(/function isCacheablePandaAnswer[\s\S]*?\n}/)?.[0] || '',
  /CLOUDFLARE_WORKERS_AI|PENDING_DRAFT/,
)

const knowledge = read('src/services/ai/hanyu-panda/knowledge/firestore-knowledge-service.js')
assert.match(knowledge, /firestore_adapter_incomplete/)
assert.match(knowledge, /if \(!Array\.isArray\(rows\) \|\| rows\.length === 0\) return/)
assert.match(knowledge, /Official vocabulary lookup failed/)

const imageView = read('src/views/admin/AdminImagesView.vue')
assert.match(imageView, /scanImageUsages/)
assert.match(imageView, /requestDelete/)
assert.match(imageView, /Xóa vĩnh viễn/)
assert.match(imageView, /pendingUsages\.value\.length > 0/)

const imageService = read('src/services/rtdb/image-library-service.js')
assert.match(imageService, /remove\(imageRecordRef\(imageId\)\)/)
assert.match(imageService, /record\.meta\.status !== 'archived'/)

const databaseRules = JSON.parse(read('database.rules.json'))
const imageWriteRule = databaseRules.rules.runtimeImages.$imageId['.write']
assert.match(imageWriteRule, /meta\/status/)
assert.match(imageWriteRule, /archived/)

console.log('PASS test:post-publish-image-delete-static')
