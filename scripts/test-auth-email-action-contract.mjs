import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const authService = await read('src/services/auth/auth-service.js')
const authActionView = await read('src/views/auth/AuthActionView.vue')
const routes = await read('src/app/router/routes.js')
const securityCard = await read('src/components/profile/AccountSecurityCard.vue')

assert.ok(authService.includes('applyActionCode'))
assert.ok(authService.includes('sendEmailVerification'))
assert.ok(authService.includes("getActionCodeSettings('/app/profile?verification=sent')"))
assert.ok(authActionView.includes("mode.value === 'verifyEmail'"))
assert.ok(authActionView.includes("mode.value === 'resetPassword'"))
assert.ok(authActionView.includes("mode.value === 'recoverEmail'"))
assert.ok(routes.includes("path: 'auth/action'"))
assert.ok(routes.includes("name: 'auth-action'"))
assert.ok(securityCard.includes('VERIFICATION_COOLDOWN_MS = 60_000'))
assert.ok(securityCard.includes('Gửi email xác minh'))
assert.ok(securityCard.includes('Kiểm tra trạng thái'))
assert.ok(securityCard.includes('Gửi liên kết đặt lại mật khẩu'))

console.log('PASS test:auth-email-action-contract')
