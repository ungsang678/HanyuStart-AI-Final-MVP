import { get, push, ref, remove, set } from 'firebase/database'

import { ASSETS } from '../../constants/assets'
import { firebaseAuth, realtimeDb } from '../firebase/firebase-app'
import {
  generateCmsImageVariants,
  generateImageVariants,
  IMAGE_VARIANTS,
  validateImageFile,
} from './media-utils'

const runtimeImagesPath = 'runtimeImages'

const ADMIN_IMAGE_USAGES = new Set([
  'library',
  'topic',
  'lesson_cover',
  'inline',
  'question',
  'banner',
  'static_preset',
])

const RUNTIME_IMAGE_STATUSES = new Set(['active', 'archived'])

function ensureRealtimeDb() {
  if (!realtimeDb) {
    throw new Error('Realtime Database chua duoc cau hinh. Kiem tra VITE_FIREBASE_DATABASE_URL.')
  }
  return realtimeDb
}

function now() {
  return Date.now()
}

function getAuthenticatedUid() {
  const uid = firebaseAuth.currentUser?.uid
  if (!uid) throw new Error('Missing authenticated user.')
  return uid
}

function normalizeAdminUsage(usage = 'library') {
  const normalized = String(usage || 'library')
  if (!ADMIN_IMAGE_USAGES.has(normalized)) {
    throw new Error('Invalid admin image usage.')
  }
  return normalized
}

function normalizeRuntimeImageStatus(status = 'active') {
  const normalized = String(status || 'active')
  if (!RUNTIME_IMAGE_STATUSES.has(normalized)) {
    throw new Error('Invalid image status.')
  }
  return normalized
}

function imageRecordRef(imageId) {
  return ref(ensureRealtimeDb(), `${runtimeImagesPath}/${imageId}`)
}

function imageMetaRef(imageId) {
  return ref(ensureRealtimeDb(), `${runtimeImagesPath}/${imageId}/meta`)
}

function imageVariantRef(imageId, variant) {
  return ref(ensureRealtimeDb(), `${runtimeImagesPath}/${imageId}/variants/${variant}`)
}

function normalizeVariantSummary(imageId, variantName, variant) {
  return {
    width: Number(variant?.width || 0),
    height: Number(variant?.height || 0),
    mimeType: variant?.mimeType || '',
    sizeBytes: Number(variant?.sizeBytes || 0),
    dataPath: `${runtimeImagesPath}/${imageId}/variants/${variantName}`,
  }
}

function isLegacyAvatarMeta(meta = {}) {
  return meta?.usage === 'avatar' || meta?.ownerRole === 'user'
}

function assertCmsImageMeta(meta = {}, imageId = '') {
  if (isLegacyAvatarMeta(meta)) throw new Error('Legacy avatar records are not CMS images.')
  if (meta.ownerRole && meta.ownerRole !== 'admin') throw new Error('CMS image owner role must be admin.')
  if (meta.usage && !ADMIN_IMAGE_USAGES.has(meta.usage)) throw new Error('Invalid CMS image usage.')
  if (imageId && meta.id && meta.id !== imageId) throw new Error('CMS image id mismatch.')
  return meta
}

function buildAtomicImageUpdates(imageId, record = {}) {
  const meta = assertCmsImageMeta(record.meta || {}, imageId)
  return {
    meta: pickStoredMeta(imageId, meta),
    variants: record.variants || {},
  }
}

function normalizeRuntimeImageMeta(imageId, meta = {}) {
  assertCmsImageMeta(meta, imageId)
  const id = meta.id || imageId
  return {
    ...meta,
    id,
    imageId: id,
    ownerUid: meta.ownerUid || '',
    ownerRole: meta.ownerRole || 'admin',
    usage: meta.usage || 'library',
    status: meta.status || 'active',
    title: meta.title || 'Untitled image',
    alt: meta.alt || meta.title || 'Runtime image',
    originalFilename: meta.originalFilename || '',
    mimeType: meta.mimeType || '',
    sizeBytes: Number(meta.sizeBytes || 0),
    width: Number(meta.width || 0),
    height: Number(meta.height || 0),
    variants: meta.variants || {},
    createdAt: meta.createdAt || null,
    updatedAt: meta.updatedAt || null,
    archivedAt: meta.archivedAt || null,
    source: {
      type: 'rtdb',
      imageId: id,
      variant: IMAGE_VARIANTS.CARD,
      fallbackPath: meta.fallbackPath || ASSETS.placeholders.image,
      alt: meta.alt || meta.title || 'Runtime image',
    },
  }
}

function pickStoredMeta(imageId, meta = {}) {
  return {
    id: meta.id || imageId,
    ownerUid: meta.ownerUid || '',
    ownerRole: meta.ownerRole || 'admin',
    usage: meta.usage || 'library',
    status: meta.status || 'active',
    title: meta.title || 'Untitled image',
    alt: meta.alt || meta.title || 'Runtime image',
    originalFilename: meta.originalFilename || '',
    mimeType: meta.mimeType || '',
    sizeBytes: Number(meta.sizeBytes || 0),
    width: Number(meta.width || 0),
    height: Number(meta.height || 0),
    variants: meta.variants || {},
    createdAt: meta.createdAt || null,
    updatedAt: meta.updatedAt || null,
    archivedAt: meta.archivedAt || null,
    fallbackPath: meta.fallbackPath || ASSETS.placeholders.image,
  }
}

function metadataFromFile({ imageId, file, title, alt, ownership, variants, previousMeta = {} }) {
  const originalSmall = variants[IMAGE_VARIANTS.ORIGINAL_SMALL]
  const baseMeta = pickStoredMeta(imageId, previousMeta)

  return {
    id: imageId,
    ownerUid: ownership.ownerUid,
    ownerRole: ownership.ownerRole,
    usage: ownership.usage,
    status: ownership.status || baseMeta.status || 'active',
    title: title || baseMeta.title || file.name,
    alt: alt || baseMeta.alt || title || file.name,
    originalFilename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    width: originalSmall.width,
    height: originalSmall.height,
    variants: Object.fromEntries(
      Object.entries(variants).map(([variantName, variant]) => [
        variantName,
        normalizeVariantSummary(imageId, variantName, variant),
      ]),
    ),
    createdAt: baseMeta.createdAt || now(),
    updatedAt: now(),
    archivedAt: baseMeta.archivedAt || null,
    fallbackPath: baseMeta.fallbackPath || ASSETS.placeholders.image,
  }
}

function runtimeImageRecordFromFile({ imageId, file, title, alt, ownership, variants, previousMeta = {} }) {
  return {
    meta: metadataFromFile({ imageId, file, title, alt, ownership, variants, previousMeta }),
    variants,
  }
}

async function getRuntimeImageRecord(imageId) {
  const snapshot = await get(imageRecordRef(imageId))
  if (!snapshot.exists()) return null

  const value = snapshot.val() || {}
  return {
    meta: pickStoredMeta(imageId, value.meta || {}),
    variants: value.variants || {},
  }
}

async function writeRuntimeImageRecord(imageId, record) {
  await set(imageRecordRef(imageId), buildAtomicImageUpdates(imageId, record))
}

async function deleteRuntimeImageRecord(imageId) {
  // FIX RTDB IMAGE DELETE: use Firebase's explicit delete operation instead of
  // overloading set(..., null). This keeps intent clear in logs and debugging.
  await remove(imageRecordRef(imageId))
}

async function updateStoredRuntimeImageMeta(imageId, mutator) {
  if (!imageId) throw new Error('Missing image id.')

  const record = await getRuntimeImageRecord(imageId)
  if (!record) throw new Error('Image does not exist.')

  const nextMeta = pickStoredMeta(imageId, record.meta)
  mutator(nextMeta)
  nextMeta.updatedAt = now()

  await writeRuntimeImageRecord(imageId, {
    meta: nextMeta,
    variants: record.variants,
  })

  return normalizeRuntimeImageMeta(imageId, nextMeta)
}

export async function listRuntimeImages({ status = 'active' } = {}) {
  try {
    const snapshot = await get(ref(ensureRealtimeDb(), runtimeImagesPath))
    const value = snapshot.val() || {}
    return Object.entries(value)
      .filter(([, record]) => !isLegacyAvatarMeta(record?.meta || {}))
      .map(([imageId, record]) => normalizeRuntimeImageMeta(imageId, record.meta || {}))
      .filter((image) => status === 'all' || image.status === status)
      .sort((left, right) => Number(right.updatedAt || 0) - Number(left.updatedAt || 0))
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function getRuntimeImageMeta(imageId) {
  if (!imageId) return null

  try {
    const snapshot = await get(imageMetaRef(imageId))
    return snapshot.exists() ? normalizeRuntimeImageMeta(imageId, snapshot.val()) : null
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function getLegacyRuntimeAvatarVariant(imageId, variant = IMAGE_VARIANTS.THUMB) {
  if (!imageId) return null

  try {
    const record = await getRuntimeImageRecord(imageId)
    if (!record || record.meta.usage !== 'avatar') return null
    return record.variants?.[variant] || null
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function getRuntimeImageVariant(imageId, variant = IMAGE_VARIANTS.CARD) {
  if (!imageId) return null

  try {
    const snapshot = await get(imageVariantRef(imageId, variant))
    return snapshot.exists() ? snapshot.val() : null
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function uploadAdminRuntimeImage({ file, title = '', alt = '', usage = 'library' } = {}) {
  try {
    const ownerUid = getAuthenticatedUid()
    const variants = await generateCmsImageVariants(file)
    const imageRef = push(ref(ensureRealtimeDb(), runtimeImagesPath))
    const imageId = imageRef.key
    const record = runtimeImageRecordFromFile({
      imageId,
      file,
      title,
      alt,
      variants,
      ownership: {
        ownerUid,
        ownerRole: 'admin',
        usage: normalizeAdminUsage(usage),
        status: 'active',
      },
    })

    await writeRuntimeImageRecord(imageId, record)

    return normalizeRuntimeImageMeta(imageId, record.meta)
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function replaceRuntimeImage({ imageId, file, title = '', alt = '' } = {}) {
  if (!imageId) throw new Error('Missing image id.')

  try {
    const previousRecord = await getRuntimeImageRecord(imageId)
    if (!previousRecord) throw new Error('Image does not exist.')

    const previousMeta = previousRecord.meta
    const variants = await generateCmsImageVariants(file)
    const record = runtimeImageRecordFromFile({
      imageId,
      file,
      title: title || previousMeta.title,
      alt: alt || previousMeta.alt,
      variants,
      previousMeta,
      ownership: {
        ownerUid: previousMeta.ownerUid,
        ownerRole: previousMeta.ownerRole,
        usage: previousMeta.usage,
        status: previousMeta.status,
      },
    })

    await writeRuntimeImageRecord(imageId, record)

    return normalizeRuntimeImageMeta(imageId, record.meta)
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function updateRuntimeImageMeta(imageId, payload = {}) {
  try {
    return await updateStoredRuntimeImageMeta(imageId, (nextMeta) => {
      const nextStatus = normalizeRuntimeImageStatus(payload.status || nextMeta.status || 'active')
      const wasArchived = nextMeta.status === 'archived'

      nextMeta.title = payload.title || 'Untitled image'
      nextMeta.alt = payload.alt || payload.altText || payload.title || 'Runtime image'
      nextMeta.status = nextStatus

      if (nextStatus === 'archived' && !wasArchived) {
        nextMeta.archivedAt = now()
      }

      if (nextStatus === 'active') {
        nextMeta.archivedAt = null
      }
    })
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function archiveRuntimeImage(imageId) {
  try {
    return await updateStoredRuntimeImageMeta(imageId, (nextMeta) => {
      nextMeta.status = 'archived'
      nextMeta.archivedAt = now()
    })
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function restoreRuntimeImage(imageId) {
  try {
    return await updateStoredRuntimeImageMeta(imageId, (nextMeta) => {
      nextMeta.status = 'active'
      nextMeta.archivedAt = null
    })
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export async function deleteRuntimeImage(imageId) {
  if (!imageId) throw new Error('Missing image id.')

  try {
    const record = await getRuntimeImageRecord(imageId)
    if (!record) throw new Error('Image does not exist.')

    assertCmsImageMeta(record.meta, imageId)

    /**
     * FIX SAFE IMAGE DELETE:
     * Chỉ xóa vĩnh viễn ảnh đã được lưu trữ. Quy trình hai bước giúp tránh
     * xóa nhầm ảnh đang hoạt động và đồng bộ với UI quản trị.
     */
    if (record.meta.status !== 'archived') {
      throw new Error('Ảnh phải được lưu trữ trước khi xóa vĩnh viễn.')
    }

    await deleteRuntimeImageRecord(imageId)
    return imageId
  } catch (error) {
    throw new Error(normalizeRtdbImageError(error))
  }
}

export { generateImageVariants, validateImageFile }

export function normalizeRtdbImageError(error) {
  if (error?.code === 'PERMISSION_DENIED' || error?.code === 'permission-denied') {
    return 'Không có quyền đọc/ghi ảnh runtime. Hãy đăng nhập lại bằng tài khoản phù hợp hoặc làm mới token custom claims.'
  }

  return error?.message || 'Không thể xử lý ảnh lúc này.'
}
