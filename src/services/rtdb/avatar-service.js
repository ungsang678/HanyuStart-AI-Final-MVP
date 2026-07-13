import { get, push, ref, remove, update } from 'firebase/database'

import { ASSETS } from '../../constants/assets'
import { realtimeDb } from '../firebase/firebase-app'
import { getLegacyRuntimeAvatarVariant } from './image-library-service'
import {
  generateAvatarVariants,
  IMAGE_VARIANTS,
  validateImageFile,
} from './media-utils'

const USER_AVATARS_PATH = 'userAvatars'

function ensureRealtimeDb() {
  if (!realtimeDb) {
    throw new Error('Realtime Database chưa được cấu hình. Kiểm tra VITE_FIREBASE_DATABASE_URL.')
  }
  return realtimeDb
}

function now() {
  return Date.now()
}

function avatarRecordPath(uid, avatarId) {
  return `${USER_AVATARS_PATH}/${uid}/${avatarId}`
}

function avatarMetaPath(uid, avatarId) {
  return `${avatarRecordPath(uid, avatarId)}/meta`
}

function avatarVariantPath(uid, avatarId, variant) {
  return `${avatarRecordPath(uid, avatarId)}/variants/${variant}`
}

function normalizeVariantSummary(uid, avatarId, variantName, variant) {
  return {
    width: Number(variant?.width || 0),
    height: Number(variant?.height || 0),
    mimeType: variant?.mimeType || '',
    sizeBytes: Number(variant?.sizeBytes || 0),
    dataPath: avatarVariantPath(uid, avatarId, variantName),
  }
}

function createAvatarMeta({ uid, avatarId, file, title, alt, variants }) {
  const profileVariant = variants[IMAGE_VARIANTS.PROFILE]
  if (!profileVariant) throw new Error('Thiếu biến thể profile của avatar.')

  const timestamp = now()
  return {
    id: avatarId,
    ownerUid: uid,
    status: 'active',
    title,
    alt,
    originalFilename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    width: profileVariant.width,
    height: profileVariant.height,
    variants: Object.fromEntries(
      Object.entries(variants).map(([variantName, variant]) => [
        variantName,
        normalizeVariantSummary(uid, avatarId, variantName, variant),
      ]),
    ),
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

function buildAtomicAvatarUpdates(uid, avatarId, meta, variants) {
  const updates = {
    [avatarMetaPath(uid, avatarId)]: meta,
  }

  for (const [variantName, variant] of Object.entries(variants)) {
    updates[avatarVariantPath(uid, avatarId, variantName)] = variant
  }

  return updates
}

export function createAvatarSource({ uid = '', avatarId = '', alt = 'User avatar' } = {}) {
  if (!uid || !avatarId) {
    return {
      type: 'none',
      fallbackPath: ASSETS.placeholders.avatar,
      alt,
    }
  }

  return {
    type: 'avatar',
    ownerUid: uid,
    avatarId,
    variant: IMAGE_VARIANTS.THUMB,
    fallbackPath: ASSETS.placeholders.avatar,
    alt,
  }
}

export function isOwnedAvatarSource(source, uid) {
  return Boolean(
    source?.type === 'avatar'
    && source?.ownerUid
    && source?.avatarId
    && source.ownerUid === uid,
  )
}

export function isLegacyAvatarSource(source) {
  return Boolean(
    source?.type === 'avatar'
    && source?.imageId
    && (!source?.ownerUid || !source?.avatarId),
  )
}

export async function uploadUserAvatar({ file, uid, fullName = '' } = {}) {
  if (!uid) throw new Error('Missing user id.')

  try {
    const validation = validateImageFile(file)
    if (!validation.valid) throw new Error(validation.error)

    const variants = await generateAvatarVariants(file)
    const avatarRef = push(ref(ensureRealtimeDb(), `${USER_AVATARS_PATH}/${uid}`))
    const avatarId = avatarRef.key
    if (!avatarId) throw new Error('Không tạo được mã avatar.')

    const alt = `Avatar ${fullName || uid}`
    const meta = createAvatarMeta({
      uid,
      avatarId,
      file,
      title: alt,
      alt,
      variants,
    })

    await update(
      ref(ensureRealtimeDb()),
      buildAtomicAvatarUpdates(uid, avatarId, meta, variants),
    )

    return {
      avatar: {
        uid,
        avatarId,
        meta,
      },
      avatarSource: createAvatarSource({ uid, avatarId, alt }),
    }
  } catch (error) {
    throw new Error(normalizeAvatarError(error))
  }
}

export async function getUserAvatarVariant(
  ownerUid,
  avatarId,
  variant = IMAGE_VARIANTS.THUMB,
) {
  if (!ownerUid || !avatarId) return null

  try {
    const snapshot = await get(ref(
      ensureRealtimeDb(),
      avatarVariantPath(ownerUid, avatarId, variant),
    ))
    return snapshot.exists() ? snapshot.val() : null
  } catch (error) {
    throw new Error(normalizeAvatarError(error))
  }
}

export async function getAvatarVariantFromSource(source = {}) {
  if (isOwnedAvatarSource(source, source.ownerUid)) {
    return getUserAvatarVariant(
      source.ownerUid,
      source.avatarId,
      source.variant || IMAGE_VARIANTS.THUMB,
    )
  }

  if (isLegacyAvatarSource(source)) {
    return getLegacyRuntimeAvatarVariant(
      source.imageId,
      source.variant || IMAGE_VARIANTS.THUMB,
    )
  }

  return null
}

export async function deleteUserAvatar({ uid, avatarId } = {}) {
  if (!uid || !avatarId) return false

  try {
    await remove(ref(ensureRealtimeDb(), avatarRecordPath(uid, avatarId)))
    return true
  } catch (error) {
    throw new Error(normalizeAvatarError(error))
  }
}

export async function deleteAvatarFromSource(source, expectedUid) {
  if (!isOwnedAvatarSource(source, expectedUid)) return false
  return deleteUserAvatar({ uid: expectedUid, avatarId: source.avatarId })
}

export function replaceUserAvatar(payload) {
  return uploadUserAvatar(payload)
}

export function removeUserAvatar(fullName = '') {
  return createAvatarSource({ alt: `Avatar ${fullName || 'User'}` })
}

export function normalizeAvatarError(error) {
  if (error?.code === 'PERMISSION_DENIED' || error?.code === 'permission-denied') {
    return 'Không có quyền xử lý avatar này.'
  }

  return error?.message || 'Không thể xử lý avatar lúc này.'
}
