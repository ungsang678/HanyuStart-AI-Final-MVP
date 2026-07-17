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
import { scanImageUsages } from '../../services/firestore/image-usage-service'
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
const pendingAction = ref('')
const pendingUsages = ref([])
const isCheckingUsages = ref(false)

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

function clearPendingAction() {
  pendingImage.value = null
  pendingAction.value = ''
  pendingUsages.value = []
  isCheckingUsages.value = false
}

function requestArchiveToggle(image) {
  pendingImage.value = image
  pendingAction.value = image.status === 'archived' ? 'restore' : 'archive'
  pendingUsages.value = []
}

async function requestDelete(image) {
  if (image.status !== 'archived') {
    toast.error(
      'Chưa thể xóa ảnh',
      'Hãy lưu trữ ảnh trước khi xóa vĩnh viễn.',
    )
    return
  }

  pendingImage.value = image
  pendingAction.value = 'delete'
  pendingUsages.value = []
  isCheckingUsages.value = true

  try {
    /**
     * FIX SAFE IMAGE DELETE:
     * Chỉ cho phép xóa khi không còn Firestore document nào tham chiếu ảnh.
     * Việc scan chỉ chạy khi admin bấm Xóa, không ảnh hưởng hiệu năng tải list.
     */
    pendingUsages.value = await scanImageUsages(image.imageId)
  } catch (error) {
    toast.error(
      'Không kiểm tra được nơi dùng ảnh',
      error.message,
    )
    clearPendingAction()
  } finally {
    isCheckingUsages.value = false
  }
}

const pendingModalTitle = computed(() => {
  if (pendingAction.value === 'delete') return 'Xóa vĩnh viễn ảnh?'
  if (pendingAction.value === 'restore') return 'Khôi phục ảnh?'
  return 'Lưu trữ ảnh?'
})

const pendingModalDescription = computed(() => {
  if (!pendingImage.value) return ''

  if (pendingAction.value === 'delete') {
    if (isCheckingUsages.value) return 'Đang kiểm tra các nội dung đang tham chiếu ảnh...'
    if (pendingUsages.value.length > 0) {
      return `Không thể xóa vì ảnh còn ${pendingUsages.value.length} nơi sử dụng. Hãy thay ảnh hoặc gỡ tham chiếu trước.`
    }
    return `${pendingImage.value.title} sẽ bị xóa vĩnh viễn khỏi Realtime Database. Hành động này không thể hoàn tác.`
  }

  return `${pendingImage.value.title} vẫn có thể đọc nếu nội dung còn tham chiếu.`
})

const canConfirmPendingAction = computed(() => (
  Boolean(pendingImage.value)
  && !imageLibraryStore.isSaving
  && !isCheckingUsages.value
  && (pendingAction.value !== 'delete' || pendingUsages.value.length === 0)
))

async function confirmPendingAction() {
  const image = pendingImage.value
  const action = pendingAction.value
  if (!image || !canConfirmPendingAction.value) return

  try {
    if (action === 'delete') {
      await imageLibraryStore.deleteImage(image.imageId)
      toast.success('Đã xóa ảnh vĩnh viễn', image.title)
      clearPendingAction()
      await loadImages(statusFilter.value)
      return
    }

    if (action === 'restore') {
      await imageLibraryStore.restoreImage(image.imageId)
    } else {
      await imageLibraryStore.archiveImage(image.imageId)
    }

    await notificationStore.createLocalOrRemoteNotification({
      recipientUserId: authStore.profile?.uid,
      roleScope: 'admin',
      type: action === 'restore' ? 'image_restored' : 'image_archived',
      title: action === 'restore' ? 'Ảnh đã được khôi phục' : 'Ảnh đã được lưu trữ',
      message: image.title,
      targetRoute: `/admin/images/${image.imageId}`,
      source: { module: 'image', entityType: 'image', entityId: image.imageId },
    })

    toast.success('Đã cập nhật ảnh', image.title)
    clearPendingAction()
    await loadImages(statusFilter.value)
  } catch (error) {
    toast.error(
      action === 'delete' ? 'Không xóa được ảnh' : 'Không cập nhật được ảnh',
      error.message,
    )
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
          <button
            v-if="image.status === 'archived'"
            type="button"
            @click="requestDelete(image)"
          >
            Xóa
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
      :title="pendingModalTitle"
      :description="pendingModalDescription"
      @close="clearPendingAction"
    >
      <p
        v-if="pendingAction === 'delete' && pendingUsages.length > 0"
        class="admin-action-note admin-action-note--error"
        role="alert"
      >
        Ảnh vẫn đang được sử dụng. Mở mục “Nơi dùng” để xử lý các tham chiếu trước khi xóa.
      </p>

      <template #footer>
        <AppButton type="button" variant="secondary" @click="clearPendingAction">Hủy</AppButton>
        <AppButton
          type="button"
          :disabled="!canConfirmPendingAction"
          @click="confirmPendingAction"
        >
          {{ pendingAction === 'delete' ? 'Xóa vĩnh viễn' : 'Xác nhận' }}
        </AppButton>
      </template>
    </AppModal>
  </section>
</template>
