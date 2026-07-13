import { defineStore } from 'pinia'

import {
  archiveRuntimeImage,
  deleteRuntimeImage,
  getRuntimeImageMeta,
  listRuntimeImages,
  replaceRuntimeImage,
  restoreRuntimeImage,
  updateRuntimeImageMeta,
  uploadAdminRuntimeImage,
} from '../services/rtdb/image-library-service'

function upsertByImageId(items, image) {
  return [image, ...items.filter((item) => item.imageId !== image.imageId)]
}

export const useImageLibraryStore = defineStore('imageLibrary', {
  state: () => ({
    images: [],
    currentImage: null,
    isLoading: false,
    isSaving: false,
    error: '',
    activeStatus: 'active',
  }),

  getters: {
    getImageById: (state) => (imageId) => (
      state.currentImage?.imageId === imageId
        ? state.currentImage
        : state.images.find((image) => image.imageId === imageId) || null
    ),
  },

  actions: {
    clearError() {
      this.error = ''
    },

    async fetchImages(status = this.activeStatus) {
      this.isLoading = true
      this.clearError()
      this.activeStatus = status

      try {
        this.images = await listRuntimeImages({ status })
        return this.images
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isLoading = false
      }
    },

    async fetchImage(imageId) {
      this.isLoading = true
      this.clearError()

      try {
        this.currentImage = await getRuntimeImageMeta(imageId)
        if (this.currentImage) this.images = upsertByImageId(this.images, this.currentImage)
        return this.currentImage
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isLoading = false
      }
    },

    async uploadImage(payload) {
      this.isSaving = true
      this.clearError()

      try {
        const image = await uploadAdminRuntimeImage(payload)
        this.currentImage = image
        this.images = upsertByImageId(this.images, image)
        return image
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },

    async replaceImage(payload) {
      this.isSaving = true
      this.clearError()

      try {
        const image = await replaceRuntimeImage(payload)
        this.currentImage = image
        this.images = upsertByImageId(this.images, image)
        return image
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },

    async updateImageMeta(imageId, payload) {
      this.isSaving = true
      this.clearError()

      try {
        const image = await updateRuntimeImageMeta(imageId, payload)
        this.currentImage = image
        this.images = upsertByImageId(this.images, image)
        return image
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },

    async archiveImage(imageId) {
      const image = await archiveRuntimeImage(imageId)
      this.currentImage = image
      this.images = this.images.map((item) => (item.imageId === imageId ? image : item))
      return image
    },

    async restoreImage(imageId) {
      const image = await restoreRuntimeImage(imageId)
      this.currentImage = image
      this.images = this.images.map((item) => (item.imageId === imageId ? image : item))
      return image
    },

    async deleteImage(imageId) {
      this.isSaving = true
      this.clearError()

      try {
        await deleteRuntimeImage(imageId)
        this.images = this.images.filter((item) => item.imageId !== imageId)
        if (this.currentImage?.imageId === imageId) this.currentImage = null
        return imageId
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },
  },
})
