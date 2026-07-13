<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminPagination from '../../components/admin/AdminPagination.vue'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge.vue'
import AdminToolbar from '../../components/admin/AdminToolbar.vue'
import SmartImage from '../../components/image/SmartImage.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppModal from '../../components/ui/AppModal.vue'
import { useClientPagination } from '../../composables/useClientPagination'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'
import { useImageLibraryStore } from '../../stores/image-library.store'
import { useNotificationStore } from '../../stores/notification.store'

const imageLibraryStore = useImageLibraryStore()
const authStore = useAuthStore()
const notificationStore = useNotificationStore()
const toast = useToast()
const searchValue = ref('')
const statusFilter = ref('active')
const pendingImage = ref(null)

const filters = computed(() => [
  { value: 'active', label: 'Đang hoạt động', active: statusFilter.value === 'active' },
  { value: 'archived', label: 'Đã lưu trữ', active: statusFilter.value === 'archived' },
  { value: 'all', label: 'Tất cả', active: statusFilter.value === 'all' },
])

const images = computed(() => {
  const query = searchValue.value.trim().toLowerCase()
  return imageLibraryStore.images.filter((image) => {
    const text = `${image.title} ${image.alt} ${image.usage}`.toLowerCase()
    return !query || text.includes(query)
  })
})

const {
  currentPage,
  pageSize,
  pageCount,
  totalItems,
  paginatedItems,
  setPage,
  resetPage,
} = useClientPagination(images, { pageSize: 9 })

watch([searchValue, statusFilter], resetPage)

async function loadImages(status = statusFilter.value) {
  statusFilter.value = status
  try {
    if (authStore.isAdmin) {
      await authStore.refreshCurrentUser().catch(() => {})
    }
    await imageLibraryStore.fetchImages(status)
  } catch (error) {
    toast.error('Không tải được thư viện ảnh', error.message)
  }
}

function requestArchiveToggle(image) {
  pendingImage.value = image
}

async function toggleArchive() {
  if (!pendingImage.value) return

  try {
    if (pendingImage.value.status === 'archived') {
      await imageLibraryStore.restoreImage(pendingImage.value.imageId)
    } else {
      await imageLibraryStore.archiveImage(pendingImage.value.imageId)
    }
    await notificationStore.createLocalOrRemoteNotification({
      recipientUserId: authStore.profile?.uid,
      roleScope: 'admin',
      type: pendingImage.value.status === 'archived' ? 'image_restored' : 'image_archived',
      title: pendingImage.value.status === 'archived' ? 'Ảnh đã được khôi phục' : 'Ảnh đã được lưu trữ',
      message: pendingImage.value.title,
      targetRoute: `/admin/images/${pendingImage.value.imageId}`,
      source: { module: 'image', entityType: 'image', entityId: pendingImage.value.imageId },
    })
    toast.success('Đã cập nhật ảnh', pendingImage.value.title)
    pendingImage.value = null
    await loadImages(statusFilter.value)
  } catch (error) {
    toast.error('Không cập nhật được ảnh', error.message)
  }
}

onMounted(() => loadImages('active'))
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader title="Hình ảnh" description="Thư viện hình ảnh runtime trên RTDB cho nội dung CMS.">
      <template #actions>
        <RouterLink class="app-button app-button--primary app-button--md" to="/admin/images/new">Tải ảnh mới</RouterLink>
      </template>
    </AdminPageHeader>

    <AdminToolbar
      v-model:search-value="searchValue"
      search-label="Tìm ảnh"
      search-placeholder="Tìm tiêu đề, alt hoặc mục đích dùng"
      :filters="filters"
      @filter="loadImages"
    />

    <p v-if="imageLibraryStore.error" class="admin-action-note admin-action-note--error" role="alert">
      {{ imageLibraryStore.error }}
    </p>
    <p v-else-if="imageLibraryStore.isLoading" class="admin-action-note" role="status">Đang tải ảnh...</p>

    <div class="admin-image-grid">
      <article v-for="image in paginatedItems" :key="image.imageId" class="admin-image-card">
        <div class="admin-image-card__preview">
          <SmartImage :source="image.source" />
        </div>
        <div>
          <h2>{{ image.title }}</h2>
          <p>{{ image.usage }} · {{ image.mimeType }} · {{ Math.round((image.sizeBytes || 0) / 1024) }}KB</p>
        </div>
        <AdminStatusBadge :status="image.status" />
        <div class="admin-row-actions">
          <RouterLink :to="`/admin/images/${image.imageId}`">Chi tiết</RouterLink>
          <RouterLink :to="`/admin/images/${image.imageId}/edit`">Sửa</RouterLink>
          <RouterLink :to="`/admin/images/${image.imageId}/replace`">Thay ảnh</RouterLink>
          <RouterLink :to="`/admin/images/${image.imageId}/usages`">Nơi dùng</RouterLink>
          <button type="button" @click="requestArchiveToggle(image)">
            {{ image.status === 'archived' ? 'Khôi phục' : 'Lưu trữ' }}
          </button>
        </div>
      </article>
    </div>

    <AdminPagination
      :current-page="currentPage"
      :page-count="pageCount"
      :total-items="totalItems"
      :page-size="pageSize"
      @page="setPage"
    />

    <AppModal
      :open="Boolean(pendingImage)"
      :title="pendingImage?.status === 'archived' ? 'Khôi phục ảnh?' : 'Lưu trữ ảnh?'"
      :description="pendingImage ? `${pendingImage.title} vẫn có thể đọc nếu nội dung còn tham chiếu.` : ''"
      @close="pendingImage = null"
    >
      <template #footer>
        <AppButton type="button" variant="secondary" @click="pendingImage = null">Hủy</AppButton>
        <AppButton type="button" @click="toggleArchive">Xác nhận</AppButton>
      </template>
    </AppModal>
  </section>
</template>
