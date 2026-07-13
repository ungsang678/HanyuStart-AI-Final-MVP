import { storeToRefs } from 'pinia'

import { useImageLibraryStore } from '../stores/image-library.store'

export function useImageLibrary() {
  const imageLibraryStore = useImageLibraryStore()
  const refs = storeToRefs(imageLibraryStore)

  return {
    ...refs,
    fetchImages: imageLibraryStore.fetchImages,
    fetchImage: imageLibraryStore.fetchImage,
    uploadImage: imageLibraryStore.uploadImage,
    replaceImage: imageLibraryStore.replaceImage,
    updateImageMeta: imageLibraryStore.updateImageMeta,
    archiveImage: imageLibraryStore.archiveImage,
    restoreImage: imageLibraryStore.restoreImage,
    clearError: imageLibraryStore.clearError,
  }
}
