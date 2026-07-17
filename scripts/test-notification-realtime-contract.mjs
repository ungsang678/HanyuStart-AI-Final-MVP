import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const serviceSource = readFileSync('src/services/firestore/notification-service.js', 'utf8')
const storeSource = readFileSync('src/stores/notification.store.js', 'utf8')
const bellSource = readFileSync('src/components/notifications/NotificationBell.vue', 'utf8')
const quizStoreSource = readFileSync('src/stores/quiz.store.js', 'utf8')

assert.match(serviceSource, /\bonSnapshot\b/u)
assert.match(serviceSource, /export function subscribeToMyNotifications/u)
assert.match(serviceSource, /recipientUserId/u)
assert.match(serviceSource, /legacyRows/u)

assert.match(storeSource, /startRealtimeSubscription/u)
assert.match(storeSource, /stopRealtimeSubscription/u)
assert.match(storeSource, /async syncNow/u)
assert.match(storeSource, /isRealtimeConnected/u)
assert.match(storeSource, /activeRealtimeKey/u)

assert.match(bellSource, /<Teleport to="body">/u)
assert.match(bellSource, /notificationStore\.startRealtimeSubscription/u)
assert.match(bellSource, /window\.addEventListener\('scroll'/u)
assert.match(bellSource, /popoverPortalRef/u)

assert.match(quizStoreSource, /notificationStore\.syncNow/u)
assert.doesNotMatch(quizStoreSource, /window\.location\.reload/u)

console.log('PASS test:notification-realtime-contract')
