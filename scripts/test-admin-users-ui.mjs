import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(
  new URL('../src/views/admin/AdminUsersView.vue', import.meta.url),
  'utf8',
)

assert.ok(source.includes('isInitialLoading'))
assert.ok(source.includes('isRefreshing'))
assert.ok(source.includes('isMutating'))
assert.ok(source.includes('admin-users-refreshing'))
assert.ok(source.includes('admin-email-label--unsynced'))
assert.ok(source.includes('Đặt lại'))
assert.ok(source.includes('forceRefresh: true'))
assert.ok(source.includes('v-if="rows.length"'))
assert.ok(!source.includes("toast.error('Không tải được người dùng'"))

console.log('PASS test:admin-users-ui')
