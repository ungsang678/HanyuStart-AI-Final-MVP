import { pathToFileURL } from 'node:url'

import {
  getSeedAccounts,
  handleSeedScriptError,
  initializeFirebaseAdmin,
} from './firebase-admin-init.mjs'

function notificationId(accountKey, suffix) {
  return `seed-${accountKey}-${suffix}`
}

function notificationRowsForAccount(account, userId, FieldValue) {
  const timestamp = FieldValue.serverTimestamp()

  if (account.key === 'admin') {
    return [
      {
        id: notificationId(account.key, 'content-review'),
        userId,
        roleScope: 'admin',
        type: 'content_review',
        title: 'Có nội dung cần rà soát',
        message: 'Một số bài học mới đang chờ kiểm tra trước khi xuất bản.',
        targetRoute: '/admin/lessons',
        isRead: false,
        isDeleted: false,
        createdAt: timestamp,
        readAt: null,
        deletedAt: null,
      },
      {
        id: notificationId(account.key, 'image-usage'),
        userId,
        roleScope: 'admin',
        type: 'image_usage',
        title: 'Ảnh đang được sử dụng',
        message: 'Một ảnh minh họa đang được tham chiếu ở nhiều bài học.',
        targetRoute: '/admin/images',
        isRead: true,
        isDeleted: false,
        createdAt: timestamp,
        readAt: timestamp,
        deletedAt: null,
      },
    ]
  }

  return [
    {
      id: notificationId(account.key, 'review-plan'),
      userId,
      roleScope: 'user',
      type: 'ai_review',
      title: 'Gợi ý ôn tập hôm nay',
      message: 'Ôn lại từ vựng chào hỏi và làm quiz để tăng điểm tốt nhất.',
      targetRoute: '/app/progress',
      isRead: false,
      isDeleted: false,
      createdAt: timestamp,
      readAt: null,
      deletedAt: null,
    },
    {
      id: notificationId(account.key, 'quiz-retry'),
      userId,
      roleScope: 'user',
      type: 'quiz_retry',
      title: 'Có quiz nên làm lại',
      message: 'Bạn có thể làm lại quiz chào hỏi để củng cố kiến thức.',
      targetRoute: '/app/quiz/lesson-greetings-basic',
      isRead: true,
      isDeleted: false,
      createdAt: timestamp,
      readAt: timestamp,
      deletedAt: null,
    },
  ]
}

export async function seedNotifications() {
  const { env, auth, db, FieldValue } = initializeFirebaseAdmin()
  const accounts = getSeedAccounts(env)

  console.log('This will create/update Firestore seed notifications in project hanyustart-ai.')

  let count = 0
  for (const account of accounts) {
    const user = await auth.getUserByEmail(account.email)
    const rows = notificationRowsForAccount(account, user.uid, FieldValue)

    for (const row of rows) {
      await db.collection('notifications').doc(row.id).set(row, { merge: true })
      count += 1
    }
  }

  console.log(`Seed notifications completed. Notifications: ${count}.`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedNotifications().catch(handleSeedScriptError)
}
