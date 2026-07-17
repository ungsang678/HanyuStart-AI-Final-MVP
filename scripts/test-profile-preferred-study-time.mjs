import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  normalizePreferredDailyStudyTime,
} from '../src/services/firestore/user-profile-normalizers.js'

assert.equal(normalizePreferredDailyStudyTime(null), null)
assert.equal(normalizePreferredDailyStudyTime(undefined), null)
assert.equal(normalizePreferredDailyStudyTime(''), null)
assert.equal(normalizePreferredDailyStudyTime(20), 20)
assert.equal(normalizePreferredDailyStudyTime('45'), 45)
assert.equal(normalizePreferredDailyStudyTime(480), 480)

for (const value of ['abc', 4, 481, 20.5]) {
  assert.throws(
    () => normalizePreferredDailyStudyTime(value),
    /Thời lượng học mỗi ngày/,
  )
}

const profileViewSource = await readFile(
  new URL('../src/views/app/ProfileView.vue', import.meta.url),
  'utf8',
)
assert.doesNotMatch(
  profileViewSource,
  /preferredDailyStudyTime\.trim\(\)/u,
  'ProfileView must not call trim() on preferredDailyStudyTime',
)

console.log('PASS test:profile-preferred-study-time')
