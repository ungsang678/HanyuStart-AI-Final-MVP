import { readonly, ref, watch } from 'vue'

import { getAvatarVariantFromSource } from '../services/rtdb/avatar-service'
import { getRuntimeImageVariant } from '../services/rtdb/image-library-service'

const runtimeImageCache = new Map()

function cacheKey(source = {}) {
  const variant = source.variant || (source.type === 'avatar' ? 'thumb' : 'card')

  if (source.type === 'avatar') {
    if (source.ownerUid && source.avatarId) {
      return `avatar:${source.ownerUid}:${source.avatarId}:${variant}`
    }
    return `avatar-legacy:${source.imageId || ''}:${variant}`
  }

  return `rtdb:${source.imageId || ''}:${variant}`
}

async function loadVariant(source = {}) {
  if (source.type === 'avatar') {
    return getAvatarVariantFromSource(source)
  }

  if (source.type === 'rtdb' && source.imageId) {
    return getRuntimeImageVariant(source.imageId, source.variant || 'card')
  }

  return null
}

export function useRuntimeImage(sourceRef) {
  const dataUrl = ref('')
  const isLoading = ref(false)
  const error = ref('')
  let loadSequence = 0

  async function load(source) {
    const sequence = ++loadSequence
    dataUrl.value = ''
    error.value = ''

    if (!source || !['rtdb', 'avatar'].includes(source.type)) {
      isLoading.value = false
      return
    }

    const key = cacheKey(source)
    if (runtimeImageCache.has(key)) {
      dataUrl.value = runtimeImageCache.get(key)
      isLoading.value = false
      return
    }

    isLoading.value = true

    try {
      const variantData = await loadVariant(source)
      if (sequence !== loadSequence) return

      if (variantData?.dataUrl) {
        runtimeImageCache.set(key, variantData.dataUrl)
        dataUrl.value = variantData.dataUrl
      }
    } catch (loadError) {
      if (sequence !== loadSequence) return
      error.value = loadError.message || 'Không tải được ảnh runtime.'
    } finally {
      if (sequence === loadSequence) isLoading.value = false
    }
  }

  watch(
    sourceRef,
    (source) => {
      load(source)
    },
    { immediate: true, deep: true },
  )

  return {
    dataUrl: readonly(dataUrl),
    isLoading: readonly(isLoading),
    error: readonly(error),
    reload: () => load(sourceRef.value),
  }
}
