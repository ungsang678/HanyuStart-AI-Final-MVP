import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const service = readFileSync('src/services/firestore/notification-service.js', 'utf8')
const store = readFileSync('src/stores/notification.store.js', 'utf8')
const bell = readFileSync('src/components/notifications/NotificationBell.vue', 'utf8')
const popover = readFileSync('src/components/notifications/NotificationPopover.vue', 'utf8')
const item = readFileSync('src/components/notifications/NotificationItem.vue', 'utf8')
const rules = readFileSync('firestore.rules', 'utf8')

assert.match(service, /getDoc\(getNotificationRef\(notificationId\)\)/u)
assert.match(service, /writeBatch\(firestoreDb\)/u)
assert.doesNotMatch(service, /Promise\.all\(notifications\.map/u)
assert.match(store, /loadError:/u)
assert.match(store, /mutationError:/u)
assert.match(store, /pendingNotificationIds:/u)
assert.match(store, /return \{ ok: false, error: this\.mutationError \}/u)
assert.match(bell, /showMutationError/u)
assert.match(popover, /v-if="notifications\.length > 0"/u)
assert.match(popover, /mutationError/u)
assert.match(item, /:disabled="isPending"/u)
assert.match(rules, /isNotificationReadTransition/u)
assert.match(rules, /isNotificationDeleteTransition/u)
assert.match(rules, /request\.resource\.data\.readAt == request\.time/u)
assert.match(rules, /request\.resource\.data\.deletedAt == request\.time/u)

console.log('PASS test:notification-mutation-contract')
