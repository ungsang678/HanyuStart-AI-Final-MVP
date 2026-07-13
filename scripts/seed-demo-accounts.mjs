import { pathToFileURL } from 'node:url'

import {
  getSeedAccounts,
  handleSeedScriptError,
  initializeFirebaseAdmin,
} from './firebase-admin-init.mjs'

const DEFAULT_AVATAR_SOURCE = {
  type: 'none',
  fallbackPath: '/assets/placeholders/placeholder-avatar-watercolor.png',
  alt: 'Ảnh đại diện',
}

async function getOrCreateAuthUser(auth, account) {
  try {
    const existingUser = await auth.getUserByEmail(account.email)
    await auth.updateUser(existingUser.uid, {
      displayName: account.fullName,
      emailVerified: true,
      disabled: false,
    })

    return {
      user: await auth.getUser(existingUser.uid),
      created: false,
    }
  } catch (error) {
    if (error?.code !== 'auth/user-not-found') throw error

    const createdUser = await auth.createUser({
      email: account.email,
      password: account.password,
      displayName: account.fullName,
      emailVerified: true,
      disabled: false,
    })

    return {
      user: createdUser,
      created: true,
    }
  }
}

async function upsertUserProfile(db, FieldValue, user, account) {
  const profileRef = db.collection('users').doc(user.uid)
  const snapshot = await profileRef.get()
  const timestamp = FieldValue.serverTimestamp()

  await profileRef.set(
    {
      uid: user.uid,
      fullName: account.fullName,
      email: account.email,
      emailVerified: true,
      role: account.role,
      status: account.status,
      avatarSource: DEFAULT_AVATAR_SOURCE,
      learningGoal:
        account.role === 'user' ? 'Hoàn thành lộ trình tiếng Trung cơ bản HSK1' : null,
      preferredDailyStudyTime: account.role === 'user' ? 20 : null,
      pronunciationConfidence: account.role === 'user' ? 'medium' : null,
      createdAt: snapshot.exists ? snapshot.data().createdAt || timestamp : timestamp,
      updatedAt: timestamp,
    },
    { merge: true },
  )
}

export async function seedDemoAccounts() {
  const { env, auth, db, FieldValue } = initializeFirebaseAdmin()
  const accounts = getSeedAccounts(env)

  console.log('This will create/update demo Firebase Auth users and Firestore seed profiles in project hanyustart-ai.')
  console.log('Existing Auth user passwords are not overwritten.')

  if (accounts.length === 0) {
    console.warn('\nNo accounts to seed. Please check your .env.seed.local file.')
    return []
  }

  const results = []

  for (const account of accounts) {
    const { user, created } = await getOrCreateAuthUser(auth, account)
    await upsertUserProfile(db, FieldValue, user, account)
    await auth.setCustomUserClaims(user.uid, {
      role: account.role,
      status: account.status,
    })
    results.push({ key: account.key, uid: user.uid, role: account.role, status: account.status, created })
  }

  console.log('Demo account seed completed.')
  for (const result of results) {
    console.log(
      `${result.key}: ${result.created ? 'created' : 'updated'} uid=${result.uid} role=${result.role} status=${result.status}`,
    )
  }

  return results
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDemoAccounts().catch(handleSeedScriptError)
}
