<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import ImagePreviewPanel from '../../components/image/ImagePreviewPanel.vue'
import ImageUploader from '../../components/image/ImageUploader.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'
import { useImageLibraryStore } from '../../stores/image-library.store'
import { useNotificationStore } from '../../stores/notification.store'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const authStore = useAuthStore()
const imageLibraryStore = useImageLibraryStore()
const notificationStore = useNotificationStore()
const selectedFile = ref(null)
const imageId = computed(() => String(route.params.imageId || ''))
const image = computed(() => imageLibraryStore.currentImage)

async function saveReplacement() {
  if (!selectedFile.value) {
    toast.warning('Chua chon anh', 'Vui long chon file thay the.')
    return
  }

  try {
    await imageLibraryStore.replaceImage({
      imageId: imageId.value,
      file: selectedFile.value,
      title: image.value?.title,
      alt: image.value?.alt,
    })
    await notificationStore.createLocalOrRemoteNotification({
      recipientUserId: authStore.profile?.uid,
      roleScope: 'admin',
      type: 'image_replaced',
      title: 'Image replaced',
      message: image.value?.title || imageId.value,
      targetRoute: `/admin/images/${imageId.value}`,
      source: { module: 'image', entityType: 'image', entityId: imageId.value },
    })
    toast.success('Da thay the anh', image.value?.title)
    await router.push(`/admin/images/${imageId.value}`)
  } catch (error) {
    toast.error('Khong thay the duoc anh', error.message)
  }
}

onMounted(() => {
  imageLibraryStore.fetchImage(imageId.value).catch((error) => toast.error('Khong tai duoc anh', error.message))
})
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader :title="`Replace ${image?.title || 'image'}`" description="Replace variants without changing imageId." />

    <div v-if="image" class="image-detail-grid">
      <ImagePreviewPanel :image="image" />
      <section class="admin-panel">
        <h2>Replacement upload</h2>
        <p class="admin-danger-note">
          Existing Firestore references keep imageId {{ image.imageId }} and will render new variants after replace.
        </p>
        <ImageUploader label="Choose replacement image" :disabled="imageLibraryStore.isSaving" @file-selected="selectedFile = $event" />
        <div class="admin-row-actions">
          <AppButton type="button" :disabled="imageLibraryStore.isSaving" @click="saveReplacement">Save replacement</AppButton>
          <AppButton :to="`/admin/images/${image.imageId}`" variant="secondary">Cancel</AppButton>
        </div>
      </section>
    </div>
  </section>
</template>
