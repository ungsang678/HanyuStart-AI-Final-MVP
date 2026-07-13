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
const imageId = computed(() => String(route.params.imageId || ''))
const image = computed(() => imageLibraryStore.currentImage)
const variantEntries = computed(() => Object.entries(image.value?.variants || {}))

async function loadImage() {
  try {
    await imageLibraryStore.fetchImage(imageId.value)
    usages.value = await scanImageUsages(imageId.value)
  } catch (error) {
    toast.error('Khong tai duoc anh', error.message)
  }
}

onMounted(loadImage)
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader :title="image?.title || 'Image detail'" description="Runtime image metadata and references from RTDB/Firestore.">
      <template #actions>
        <AppButton v-if="image" :to="`/admin/images/${image.imageId}/edit`" variant="secondary">Edit metadata</AppButton>
      </template>
    </AdminPageHeader>

    <p v-if="imageLibraryStore.isLoading" class="admin-action-note" role="status">Dang tai anh...</p>
    <p v-else-if="imageLibraryStore.error" class="admin-action-note admin-action-note--error" role="alert">
      {{ imageLibraryStore.error }}
    </p>

    <template v-if="image">
      <div class="image-detail-grid">
        <ImagePreviewPanel :image="image" />

        <section class="admin-panel">
          <h2>Variant info</h2>
          <div class="admin-activity-list">
            <article v-for="[name, variant] in variantEntries" :key="name" class="admin-activity-item">
              <strong>{{ name }}</strong>
              <span>{{ variant.width }}x{{ variant.height }} · {{ Math.round((variant.sizeBytes || 0) / 1024) }}KB</span>
            </article>
          </div>
        </section>
      </div>

      <section class="admin-panel">
        <h2>Usages</h2>
        <ImageUsageList :usages="usages" />
      </section>
    </template>
  </section>
</template>
