<script setup>
import { computed, onMounted, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import ImageMetadataForm from '../../components/image/ImageMetadataForm.vue'
import ImagePreviewPanel from '../../components/image/ImagePreviewPanel.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { useToast } from '../../composables/useToast'
import { useImageLibraryStore } from '../../stores/image-library.store'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const imageLibraryStore = useImageLibraryStore()
const imageId = computed(() => String(route.params.imageId || ''))
const image = computed(() => imageLibraryStore.currentImage)
const form = reactive({
  title: '',
  altText: '',
  imageType: 'library',
  status: 'active',
})

function hydrateForm() {
  Object.assign(form, {
    title: image.value?.title || '',
    altText: image.value?.alt || '',
    imageType: image.value?.usage || 'library',
    status: image.value?.status || 'active',
  })
}

function updateForm(value) {
  Object.assign(form, value)
}

async function saveImage() {
  try {
    await imageLibraryStore.updateImageMeta(imageId.value, {
      title: form.title,
      alt: form.altText,
      status: form.status,
    })
    toast.success('Da luu metadata anh', form.title)
    await router.push(`/admin/images/${imageId.value}`)
  } catch (error) {
    toast.error('Khong luu duoc metadata anh', error.message)
  }
}

watch(image, hydrateForm)
onMounted(async () => {
  await imageLibraryStore.fetchImage(imageId.value)
  hydrateForm()
})
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader :title="`Edit ${image?.title || 'image'}`" description="Update RTDB runtime image metadata." />

    <div v-if="image" class="image-detail-grid">
      <ImagePreviewPanel :image="image" />
      <section class="admin-panel">
        <h2>Metadata</h2>
        <ImageMetadataForm :model-value="form" @update:model-value="updateForm" />
        <div class="admin-row-actions">
          <AppButton type="button" :disabled="imageLibraryStore.isSaving" @click="saveImage">Save changes</AppButton>
          <AppButton :to="`/admin/images/${image.imageId}`" variant="secondary">Back to detail</AppButton>
        </div>
      </section>
    </div>
  </section>
</template>
