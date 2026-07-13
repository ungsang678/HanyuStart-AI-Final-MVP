<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import ImageMetadataForm from '../../components/image/ImageMetadataForm.vue'
import ImageUploader from '../../components/image/ImageUploader.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'
import { useImageLibraryStore } from '../../stores/image-library.store'
import { useNotificationStore } from '../../stores/notification.store'

const router = useRouter()
const toast = useToast()
const authStore = useAuthStore()
const imageLibraryStore = useImageLibraryStore()
const notificationStore = useNotificationStore()
const selectedFile = ref(null)
const notice = ref('')
const form = reactive({
  title: '',
  altText: '',
  imageType: 'lesson_cover',
  status: 'active',
})

function updateForm(value) {
  Object.assign(form, value)
}

function selectFile(file) {
  selectedFile.value = file
}

async function saveImage() {
  notice.value = ''
  if (!selectedFile.value) {
    notice.value = 'Vui long chon file anh.'
    return
  }

  try {
    const image = await imageLibraryStore.uploadImage({
      file: selectedFile.value,
      title: form.title || selectedFile.value.name,
      alt: form.altText || form.title || selectedFile.value.name,
      usage: form.imageType || 'library',
    })
    await notificationStore.createLocalOrRemoteNotification({
      recipientUserId: authStore.profile?.uid,
      roleScope: 'admin',
      type: 'image_uploaded',
      title: 'Image uploaded',
      message: image.title,
      targetRoute: `/admin/images/${image.imageId}`,
      source: { module: 'image', entityType: 'image', entityId: image.imageId },
    })
    toast.success('Da upload anh', image.title)
    await router.push(`/admin/images/${image.imageId}`)
  } catch (error) {
    notice.value = error.message
    toast.error('Khong upload duoc anh', error.message)
  }
}
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader title="New image" description="Upload runtime image variants to Realtime Database." />

    <div class="image-detail-grid">
      <section class="admin-panel">
        <ImageUploader label="Choose runtime image" :disabled="imageLibraryStore.isSaving" @file-selected="selectFile" />
        <ImageMetadataForm :model-value="form" @update:model-value="updateForm" />
        <div class="admin-row-actions">
          <AppButton type="button" :disabled="imageLibraryStore.isSaving" @click="saveImage">
            {{ imageLibraryStore.isSaving ? 'Uploading...' : 'Save image' }}
          </AppButton>
          <AppButton to="/admin/images" variant="secondary">Cancel</AppButton>
        </div>
        <p v-if="notice" class="admin-action-note admin-action-note--error" role="alert">{{ notice }}</p>
      </section>
    </div>
  </section>
</template>
