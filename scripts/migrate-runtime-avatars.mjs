import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { cert, deleteApp, initializeApp } from 'firebase-admin/app'
import { getDatabase } from 'firebase-admin/database'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

import { getSeedEnv, parseEnvFile, SeedSetupError } from './firebase-admin-init.mjs'

const WRITE_MODE = process.argv.includes('--write')
const DRY_RUN_MODE = !WRITE_MODE

function getAppEnv() {
  return existsSync('.env.local') ? parseEnvFile('.env.local') : {}
}

function requireValue(value, message) {
  if (!value) throw new SeedSetupError(message)
  return value
}

function normalizeVariant(variant) {
  if (!variant?.dataUrl) return null
  return {
    dataUrl: variant.dataUrl,
    width: Number(variant.width || 0),
    height: Number(variant.height || 0),
    mimeType: variant.mimeType || 'image/png',
    sizeBytes: Number(variant.sizeBytes || 0),
    createdAt: Number(variant.createdAt || Date.now()),
  }
}

function buildAvatarRecord({ uid, avatarId, legacyRecord }) {
  const legacyMeta = legacyRecord?.meta || {}
  const legacyThumb = normalizeVariant(legacyRecord?.variants?.thumb)
  if (!legacyThumb) throw new Error('Legacy avatar does not have a usable thumb variant.')

  const profileVariant = { ...legacyThumb }
  const timestamp = Date.now()
  const title = legacyMeta.title || `Avatar ${uid}`
  const alt = legacyMeta.alt || title

  const summary = (name, variant) => ({
    width: variant.width,
    height: variant.height,
    mimeType: variant.mimeType,
    sizeBytes: variant.sizeBytes,
    dataPath: `userAvatars/${uid}/${avatarId}/variants/${name}`,
  })

  return {
    meta: {
      id: avatarId,
      ownerUid: uid,
      status: legacyMeta.status === 'archived' ? 'archived' : 'active',
      title,
      alt,
      originalFilename: legacyMeta.originalFilename || 'legacy-avatar',
      mimeType: profileVariant.mimeType,
      sizeBytes: Number(legacyMeta.sizeBytes || profileVariant.sizeBytes || 0),
      width: profileVariant.width,
      height: profileVariant.height,
      variants: {
        thumb: summary('thumb', legacyThumb),
        profile: summary('profile', profileVariant),
      },
      createdAt: Number(legacyMeta.createdAt || timestamp),
      updatedAt: timestamp,
    },
    variants: {
      thumb: legacyThumb,
      profile: profileVariant,
    },
  }
}

function buildAvatarSource({ uid, avatarId, legacyMeta }) {
  return {
    type: 'avatar',
    ownerUid: uid,
    avatarId,
    variant: 'thumb',
    fallbackPath: legacyMeta?.fallbackPath || '/assets/placeholders/placeholder-avatar-watercolor.png',
    alt: legacyMeta?.alt || legacyMeta?.title || `Avatar ${uid}`,
  }
}

async function main() {
  const seedEnv = getSeedEnv()
  const appEnv = getAppEnv()
  const serviceAccountPath = resolve(requireValue(
    seedEnv.FIREBASE_SERVICE_ACCOUNT_PATH,
    'FIREBASE_SERVICE_ACCOUNT_PATH is missing in .env.seed.local.',
  ))
  const databaseURL = requireValue(
    seedEnv.FIREBASE_DATABASE_URL
      || seedEnv.VITE_FIREBASE_DATABASE_URL
      || appEnv.VITE_FIREBASE_DATABASE_URL,
    'FIREBASE_DATABASE_URL or VITE_FIREBASE_DATABASE_URL is missing.',
  )

  if (!existsSync(serviceAccountPath)) {
    throw new SeedSetupError('Firebase service account file was not found.')
  }

  const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'))
  const expectedProjectId = appEnv.VITE_FIREBASE_PROJECT_ID || serviceAccount.project_id
  if (serviceAccount.project_id !== expectedProjectId) {
    throw new SeedSetupError(
      `Project mismatch: service account=${serviceAccount.project_id}, expected=${expectedProjectId}.`,
    )
  }

  const app = initializeApp({
    credential: cert(serviceAccount),
    projectId: serviceAccount.project_id,
    databaseURL,
  }, `avatar-migration-${Date.now()}`)

  const firestore = getFirestore(app)
  const rtdb = getDatabase(app)
  const usersSnapshot = await firestore.collection('users').get()
  const plan = []

  for (const userDoc of usersSnapshot.docs) {
    const user = userDoc.data() || {}
    const source = user.avatarSource || {}

    if (source.type !== 'avatar' || !source.imageId || (source.ownerUid && source.avatarId)) {
      continue
    }

    const uid = userDoc.id
    const imageId = source.imageId
    const legacySnapshot = await rtdb.ref(`runtimeImages/${imageId}`).get()

    if (!legacySnapshot.exists()) {
      plan.push({ uid, imageId, status: 'skip_missing_legacy_record' })
      continue
    }

    const legacyRecord = legacySnapshot.val() || {}
    const legacyMeta = legacyRecord.meta || {}

    if (legacyMeta.usage !== 'avatar' || legacyMeta.ownerUid !== uid) {
      plan.push({ uid, imageId, status: 'skip_owner_or_usage_mismatch' })
      continue
    }

    const avatarId = imageId
    const newRecord = buildAvatarRecord({ uid, avatarId, legacyRecord })
    const newSource = buildAvatarSource({ uid, avatarId, legacyMeta })

    plan.push({ uid, imageId, avatarId, status: WRITE_MODE ? 'migrate' : 'would_migrate' })

    if (DRY_RUN_MODE) continue

    const newAvatarRef = rtdb.ref(`userAvatars/${uid}/${avatarId}`)
    await newAvatarRef.set(newRecord)

    try {
      await userDoc.ref.update({
        avatarSource: newSource,
        updatedAt: FieldValue.serverTimestamp(),
      })
    } catch (error) {
      await newAvatarRef.remove().catch(() => undefined)
      throw error
    }

    const verifyUser = await userDoc.ref.get()
    const verifyAvatar = await newAvatarRef.get()
    const verifiedSource = verifyUser.data()?.avatarSource || {}

    if (
      !verifyAvatar.exists()
      || verifiedSource.ownerUid !== uid
      || verifiedSource.avatarId !== avatarId
    ) {
      throw new Error(`Verification failed for user ${uid}. Legacy record was preserved.`)
    }

    await rtdb.ref(`runtimeImages/${imageId}`).remove()
  }

  console.log(JSON.stringify({
    mode: WRITE_MODE ? 'write' : 'dry-run',
    projectId: serviceAccount.project_id,
    candidates: plan.length,
    plan,
  }, null, 2))

  await deleteApp(app)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
