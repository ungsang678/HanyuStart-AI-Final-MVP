import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const authService = await read('src/services/auth/auth-service.js')
const authStore = await read('src/stores/auth.store.js')
const resetView = await read('src/views/auth/ResetPasswordView.vue')

assert.ok(authService.includes('verifyPasswordResetCode'))
assert.ok(authService.includes('confirmPasswordReset'))
assert.ok(authStore.includes('validatePasswordResetCode'))
assert.ok(resetView.includes('await authStore.validatePasswordResetCode(resetCode.value)'))
assert.ok(resetView.includes("state.value = 'checking'"))
assert.ok(resetView.includes("state.value = 'ready'"))
assert.ok(resetView.includes("state: 'expired'"))
assert.ok(resetView.includes("state: 'invalid'"))
assert.ok(resetView.indexOf('validatePasswordResetCode') < resetView.indexOf('await authStore.resetPassword'))

console.log('PASS test:auth-reset-code-validation')
