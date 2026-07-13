export const IMAGE_VARIANTS = Object.freeze({
  THUMB: 'thumb',
  PROFILE: 'profile',
  CARD: 'card',
  ORIGINAL_SMALL: 'originalSmall',
})

export const CMS_IMAGE_VARIANT_NAMES = Object.freeze([
  IMAGE_VARIANTS.THUMB,
  IMAGE_VARIANTS.CARD,
  IMAGE_VARIANTS.ORIGINAL_SMALL,
])

export const AVATAR_VARIANT_NAMES = Object.freeze([
  IMAGE_VARIANTS.THUMB,
  IMAGE_VARIANTS.PROFILE,
])

export const CMS_IMAGE_USAGES = Object.freeze([
  'library',
  'topic',
  'lesson_cover',
  'inline',
  'question',
  'banner',
  'static_preset',
])

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
])

export const MAX_ORIGINAL_IMAGE_BYTES = 2 * 1024 * 1024

const VARIANT_LIMITS = Object.freeze({
  [IMAGE_VARIANTS.THUMB]: { maxDimension: 160, maxBytes: 90 * 1024 },
  [IMAGE_VARIANTS.PROFILE]: { maxDimension: 320, maxBytes: 220 * 1024 },
  [IMAGE_VARIANTS.CARD]: { maxDimension: 640, maxBytes: 360 * 1024 },
  [IMAGE_VARIANTS.ORIGINAL_SMALL]: { maxDimension: 1024, maxBytes: 760 * 1024 },
})

export function dataUrlSizeBytes(dataUrl) {
  if (!dataUrl) return 0
  const base64 = String(dataUrl).split(',')[1] || ''
  return Math.ceil((base64.length * 3) / 4)
}

export function validateImageFile(file) {
  if (!file) return { valid: false, error: 'Vui lòng chọn một file ảnh.' }
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
    return { valid: false, error: 'Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.' }
  }
  if (file.size > MAX_ORIGINAL_IMAGE_BYTES) {
    return { valid: false, error: 'Ảnh gốc tối đa 2MB. Vui lòng chọn ảnh nhỏ hơn.' }
  }
  return { valid: true, error: '' }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Không đọc được file ảnh.'))
    reader.readAsDataURL(file)
  })
}

async function loadImage(file) {
  const dataUrl = await readFileAsDataUrl(file)

  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Không tải được ảnh để xử lý.'))
    image.src = dataUrl
  })
}

function getScaledSize(width, height, maxDimension) {
  const ratio = Math.min(1, maxDimension / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

function canvasToLimitedDataUrl(canvas, mimeType, maxBytes) {
  const outputMimeType = mimeType === 'image/png' ? 'image/png' : mimeType
  let quality = outputMimeType === 'image/png' ? undefined : 0.86
  let dataUrl = canvas.toDataURL(outputMimeType, quality)

  while (quality && dataUrlSizeBytes(dataUrl) > maxBytes && quality > 0.5) {
    quality -= 0.08
    dataUrl = canvas.toDataURL(outputMimeType, quality)
  }

  return dataUrl
}

async function createVariant(image, file, variantName) {
  const limit = VARIANT_LIMITS[variantName]
  if (!limit) throw new Error(`Biến thể ảnh không được hỗ trợ: ${variantName}`)

  const size = getScaledSize(image.naturalWidth, image.naturalHeight, limit.maxDimension)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height

  const context = canvas.getContext('2d')
  if (!context) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh bằng canvas.')
  context.drawImage(image, 0, 0, size.width, size.height)

  const dataUrl = canvasToLimitedDataUrl(canvas, file.type, limit.maxBytes)
  const sizeBytes = dataUrlSizeBytes(dataUrl)

  if (sizeBytes > limit.maxBytes * 1.2) {
    throw new Error('Ảnh sau khi nén vẫn quá lớn. Vui lòng chọn ảnh nhỏ hơn.')
  }

  return {
    dataUrl,
    width: size.width,
    height: size.height,
    mimeType: file.type,
    sizeBytes,
    createdAt: Date.now(),
  }
}

export async function generateImageVariants(file, variantNames = CMS_IMAGE_VARIANT_NAMES) {
  const validation = validateImageFile(file)
  if (!validation.valid) throw new Error(validation.error)
  if (typeof document === 'undefined') throw new Error('Cần trình duyệt để xử lý ảnh.')

  const uniqueVariantNames = [...new Set(variantNames)]
  if (!uniqueVariantNames.length) throw new Error('Không có biến thể ảnh nào được yêu cầu.')

  const image = await loadImage(file)
  const variants = {}

  for (const variantName of uniqueVariantNames) {
    variants[variantName] = await createVariant(image, file, variantName)
  }

  return variants
}

export function generateCmsImageVariants(file) {
  return generateImageVariants(file, CMS_IMAGE_VARIANT_NAMES)
}

export function generateAvatarVariants(file) {
  return generateImageVariants(file, AVATAR_VARIANT_NAMES)
}
