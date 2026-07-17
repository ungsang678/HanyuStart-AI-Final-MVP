import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const userService = await read('src/services/firestore/user-service.js')
const adminUsersView = await read('src/views/admin/AdminUsersView.vue')

const snapshotBlock = userService.split('async function getAdminUsersSnapshot')[1]
  .split('export async function adminListUsersPage')[0]
const loadBlock = adminUsersView.split('async function loadUsers')[1]
  .split('async function changePage')[0]

assert.ok(snapshotBlock.includes("orderBy(documentId(), 'asc')"))
assert.ok(!snapshotBlock.includes('where('))
assert.ok(!snapshotBlock.includes("orderBy('fullName'"))
assert.ok(userService.includes("return 'unsynced'"))
assert.ok(userService.includes('ADMIN_USER_CACHE_TTL_MS'))
assert.ok(userService.includes('verificationState'))
assert.ok(adminUsersView.includes('latestRequestId'))
assert.ok(adminUsersView.includes('requestId !== latestRequestId'))
assert.ok(!loadBlock.includes('toast.error'))
assert.ok(adminUsersView.includes('Không tải được bộ lọc này'))
assert.ok(adminUsersView.includes('Chưa đồng bộ'))

console.log('PASS test:admin-users-query-contract')
