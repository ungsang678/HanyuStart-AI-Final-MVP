import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const authService = await read('src/services/auth/auth-service.js')
const authStore = await read('src/stores/auth.store.js')
const profileView = await read('src/views/app/ProfileView.vue')
const authGuard = await read('src/app/guards/auth-guard.js')
const blockedGuard = await read('src/app/guards/blocked-guard.js')

const registerBlock = authService.split('export async function registerWithEmail')[1]
  .split('export async function loginWithEmail')[0]

assert.ok(registerBlock.includes('createUserWithEmailAndPassword'))
assert.ok(!registerBlock.includes('sendEmailVerification('))
assert.ok(authService.includes('Email verification is intentionally optional'))
assert.ok(profileView.includes('AccountSecurityCard'))
assert.ok(authStore.includes('resendVerificationEmail'))
assert.ok(!authGuard.includes('emailVerified'))
assert.ok(!blockedGuard.includes('emailVerified'))

console.log('PASS test:auth-optional-verification')
