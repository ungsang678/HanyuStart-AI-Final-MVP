<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import ImagePreviewPanel from '../../components/image/ImagePreviewPanel.vue'
import ImageUsageList from '../../components/image/ImageUsageList.vue'
import AppButton from '../../components/ui/AppButton.vue'
import { useToast } from '../../composables/useToast'
import { scanImageUsages } from '../../services/firestore/image-usage-service'
import { useImageLibraryStore } from '../../stores/image-library.store'

const route = useRoute()
const toast = useToast()
const imageLibraryStore = useImageLibraryStore()
const usages = ref([])
const isLoadingUsages = ref(false)
const imageId = computed(() => String(route.params.imageId || ''))
const image = computed(() => imageLibraryStore.currentImage)

async function loadPage() {
  isLoadingUsages.value = true
  try {
    await imageLibraryStore.fetchImage(imageId.value)
    usages.value = await scanImageUsages(imageId.value)
  } catch (error) {
    toast.error('Khong scan duoc usage', error.message)
  } finally {
    isLoadingUsages.value = false
  }
}

onMounted(loadPage)
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader :title="image ? `Usages: ${image.title}` : 'Image usages'" description="Scan Firestore references to this runtime image.">
      <template #actions>
        <AppButton v-if="image" :to="`/admin/images/${image.imageId}`" variant="secondary">Back to detail</AppButton>
      </template>
    </AdminPageHeader>

    <p v-if="isLoadingUsages" class="admin-action-note" role="status">Dang scan usage...</p>

    <div v-if="image" class="image-detail-grid">
      <ImagePreviewPanel :image="image" />
      <section class="admin-panel">
        <h2>Usage scan summary</h2>
        <p>{{ usages.length }} references found for this image.</p>
        <p v-if="usages.length > 0" class="admin-danger-note">
          Archive is allowed, but existing content may fallback if runtime image is unavailable.
        </p>
        <p v-else class="mock-ui-note">Anh nay chua duoc dung trong noi dung nao.</p>
      </section>
    </div>

    <section class="admin-panel">
      <h2>References</h2>
      <ImageUsageList :usages="usages" />
    </section>
  </section>
</template>
