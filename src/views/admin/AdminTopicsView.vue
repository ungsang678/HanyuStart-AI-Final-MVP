<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'

import AdminDataTable from '../../components/admin/AdminDataTable.vue'
import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminPagination from '../../components/admin/AdminPagination.vue'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge.vue'
import AdminToolbar from '../../components/admin/AdminToolbar.vue'
import ImagePicker from '../../components/image/ImagePicker.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppModal from '../../components/ui/AppModal.vue'
import { LEARNING_LEVELS, LEARNING_STATUSES } from '../../constants/learning'
import { useClientPagination } from '../../composables/useClientPagination'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'
import { useAdminCmsStore } from '../../stores/admin-cms.store'
import { useNotificationStore } from '../../stores/notification.store'

const adminCmsStore = useAdminCmsStore()
const authStore = useAuthStore()
const notificationStore = useNotificationStore()
const toast = useToast()
const searchValue = ref('')
const statusFilter = ref('all')
const isTopicModalOpen = ref(false)
const editingTopicId = ref('')
const pendingTopicAction = ref(null)
const pendingTopicDelete = ref(null)
const topicDeleteInspection = ref(null)
const isInspectingDelete = ref(false)
const topicNotice = ref('')

const topicForm = reactive({
  titleVi: '',
  titleHanzi: '',
  pinyin: '',
  descriptionVi: '',
  level: LEARNING_LEVELS.BEGINNER,
  status: LEARNING_STATUSES.DRAFT,
  sortOrder: 0,
  iconSource: null,
})

const columns = [
  { key: 'titleVi', label: 'Chủ đề' },
  { key: 'lessonCount', label: 'Bài học' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'sortOrder', label: 'Thứ tự' },
  { key: 'actions', label: 'Thao tác' },
]

const filterItems = computed(() => [
  { value: 'all', label: 'Tất cả', active: statusFilter.value === 'all' },
  {
    value: LEARNING_STATUSES.PUBLISHED,
    label: 'Đã xuất bản',
    active: statusFilter.value === LEARNING_STATUSES.PUBLISHED,
  },
  {
    value: LEARNING_STATUSES.DRAFT,
    label: 'Bản nháp',
    active: statusFilter.value === LEARNING_STATUSES.DRAFT,
  },
  {
    value: LEARNING_STATUSES.ARCHIVED,
    label: 'Đã lưu trữ',
    active: statusFilter.value === LEARNING_STATUSES.ARCHIVED,
  },
])

const rows = computed(() => {
  const query = searchValue.value.trim().toLowerCase()
  return adminCmsStore.topics
    .filter((topic) => statusFilter.value === 'all' || topic.status === statusFilter.value)
    .filter((topic) => {
      const text = `${topic.titleVi} ${topic.titleHanzi} ${topic.pinyin}`.toLowerCase()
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
} = useClientPagination(rows, { pageSize: 10 })

watch([searchValue, statusFilter], resetPage)

function resetTopicForm() {
  Object.assign(topicForm, {
    titleVi: '',
    titleHanzi: '',
    pinyin: '',
    descriptionVi: '',
    level: LEARNING_LEVELS.BEGINNER,
    status: LEARNING_STATUSES.DRAFT,
    sortOrder: adminCmsStore.topics.length + 1,
    iconSource: null,
  })
}

function openCreateTopic() {
  editingTopicId.value = ''
  resetTopicForm()
  topicNotice.value = ''
  isTopicModalOpen.value = true
}

function openEditTopic(topic) {
  editingTopicId.value = topic.id
  Object.assign(topicForm, {
    titleVi: topic.titleVi,
    titleHanzi: topic.titleHanzi,
    pinyin: topic.pinyin,
    descriptionVi: topic.descriptionVi,
    level: topic.level,
    status: topic.status,
    sortOrder: topic.sortOrder,
    iconSource: topic.iconSource,
  })
  topicNotice.value = ''
  isTopicModalOpen.value = true
}

async function saveTopic() {
  topicNotice.value = ''

  try {
    const topic = await adminCmsStore.saveTopic(editingTopicId.value, topicForm)
    await notificationStore.createLocalOrRemoteNotification({
      recipientUserId: authStore.profile?.uid,
      roleScope: 'admin',
      type: editingTopicId.value ? 'topic_updated' : 'topic_created',
      title: editingTopicId.value ? 'Chủ đề đã được cập nhật' : 'Chủ đề nháp đã được tạo',
      message: topic.titleVi,
      targetRoute: '/admin/topics',
      source: {
        module: 'admin_cms',
        entityType: 'topic',
        entityId: topic.id,
      },
    })
    topicNotice.value = editingTopicId.value
      ? 'Đã lưu thay đổi chủ đề.'
      : 'Đã tạo chủ đề mới.'
    toast.success('Đã lưu chủ đề', topic.titleVi)
    isTopicModalOpen.value = false
  } catch (error) {
    topicNotice.value = error.message
    toast.error('Không lưu được chủ đề', error.message)
  }
}

function requestTopicAction(topic, action) {
  pendingTopicAction.value = { topic, action }
}

async function confirmTopicAction() {
  if (!pendingTopicAction.value) return

  const { topic, action } = pendingTopicAction.value
  try {
    const nextTopic = await adminCmsStore.changeTopicStatus(topic, action)
    await notificationStore.createLocalOrRemoteNotification({
      recipientUserId: authStore.profile?.uid,
      roleScope: 'admin',
      type: `topic_${action}`,
      title: `Chủ đề ${action}`,
      message: nextTopic.titleVi,
      targetRoute: '/admin/topics',
      source: {
        module: 'admin_cms',
        entityType: 'topic',
        entityId: nextTopic.id,
      },
    })
    toast.success('Đã cập nhật chủ đề', `${nextTopic.titleVi}: ${nextTopic.status}`)
    pendingTopicAction.value = null
  } catch (error) {
    toast.error('Không cập nhật được chủ đề', error.message)
  }
}

/**
 * FIX P0 - archived-only hard delete:
 * Nút Xóa chỉ xuất hiện cho topic archived. Trước khi mở xác nhận, service dùng
 * aggregate query để kiểm tra lesson và kiểm tra ảnh runtime đang được tham chiếu.
 */
async function requestTopicDelete(topic) {
  pendingTopicDelete.value = topic
  topicDeleteInspection.value = null
  isInspectingDelete.value = true

  try {
    topicDeleteInspection.value = await adminCmsStore.inspectTopicDelete(topic.id)
  } catch (error) {
    pendingTopicDelete.value = null
    toast.error('Không kiểm tra được điều kiện xóa', error.message)
  } finally {
    isInspectingDelete.value = false
  }
}

function closeTopicDeleteModal() {
  if (adminCmsStore.isSaving) return
  pendingTopicDelete.value = null
  topicDeleteInspection.value = null
}

async function confirmTopicDelete() {
  const topic = pendingTopicDelete.value
  const inspection = topicDeleteInspection.value
  if (!topic?.id || !inspection?.canDelete) return

  try {
    await adminCmsStore.deleteTopic(topic.id)

    // Notification là best-effort; không được biến một delete đã commit thành lỗi UI.
    notificationStore.createLocalOrRemoteNotification({
      recipientUserId: authStore.profile?.uid,
      roleScope: 'admin',
      type: 'topic_deleted',
      title: 'Chủ đề đã được xóa vĩnh viễn',
      message: topic.titleVi,
      targetRoute: '/admin/topics',
      source: {
        module: 'admin_cms',
        entityType: 'topic',
        entityId: topic.id,
      },
    }).catch((error) => {
      console.warn('[AdminTopics] Delete notification failed', {
        code: error?.code || null,
        message: error?.message || null,
      })
    })

    toast.success('Đã xóa chủ đề', topic.titleVi)
    closeTopicDeleteModal()
  } catch (error) {
    topicDeleteInspection.value = error.inspection || topicDeleteInspection.value
    toast.error('Không xóa được chủ đề', error.message)
  }
}

onMounted(() => {
  adminCmsStore.fetchTopics({ includeArchived: true }).catch((error) => {
    toast.error('Không tải được chủ đề', error.message)
  })
})
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader title="Chủ đề" description="Quản lý chủ đề học từ Firestore.">
      <template #actions>
        <AppButton type="button" @click="openCreateTopic">Tạo chủ đề</AppButton>
      </template>
    </AdminPageHeader>

    <AdminToolbar
      v-model:search-value="searchValue"
      search-label="Tìm chủ đề"
      search-placeholder="Tìm tiêu đề, Hanzi hoặc pinyin"
      :filters="filterItems"
      @filter="statusFilter = $event"
    />

    <p v-if="adminCmsStore.error" class="admin-action-note admin-action-note--error" role="alert">
      {{ adminCmsStore.error }}
    </p>
    <p v-else-if="adminCmsStore.isLoading" class="admin-action-note" role="status">
      Đang tải chủ đề...
    </p>

    <AdminDataTable :columns="columns" :rows="paginatedItems">
      <template #titleVi="{ row }">
        <strong>{{ row.titleVi }}</strong>
        <p>{{ row.titleHanzi }} · {{ row.pinyin }}</p>
      </template>
      <template #status="{ row }">
        <AdminStatusBadge :status="row.status" />
      </template>
      <template #actions="{ row }">
        <div class="admin-row-actions">
          <button type="button" @click="openEditTopic(row)">Sửa</button>

          <template v-if="row.status === LEARNING_STATUSES.DRAFT">
            <button type="button" @click="requestTopicAction(row, 'publish')">
              Xuất bản
            </button>
            <button type="button" @click="requestTopicAction(row, 'archive')">
              Lưu trữ
            </button>
          </template>

          <template v-else-if="row.status === LEARNING_STATUSES.PUBLISHED">
            <button type="button" @click="requestTopicAction(row, 'unpublish')">
              Ngừng xuất bản
            </button>
            <button type="button" @click="requestTopicAction(row, 'archive')">
              Lưu trữ
            </button>
          </template>

          <template v-else-if="row.status === LEARNING_STATUSES.ARCHIVED">
            <button type="button" @click="requestTopicAction(row, 'unarchive')">
              Khôi phục
            </button>
            <button type="button" @click="requestTopicDelete(row)">
              Xóa
            </button>
          </template>
        </div>
      </template>
    </AdminDataTable>

    <AdminPagination
      :current-page="currentPage"
      :page-count="pageCount"
      :total-items="totalItems"
      :page-size="pageSize"
      @page="setPage"
    />

    <p v-if="topicNotice && !isTopicModalOpen" class="admin-action-note" role="status">
      {{ topicNotice }}
    </p>

    <AppModal
      :open="isTopicModalOpen"
      :title="editingTopicId ? 'Sửa chủ đề' : 'Tạo chủ đề'"
      description="Thay đổi được lưu vào Firestore."
      @close="isTopicModalOpen = false"
    >
      <div class="admin-form-stack">
        <label class="admin-field">
          <span>Tiêu đề tiếng Việt</span>
          <input v-model="topicForm.titleVi" type="text" />
        </label>
        <label class="admin-field">
          <span>Tiêu đề Hanzi</span>
          <input v-model="topicForm.titleHanzi" type="text" />
        </label>
        <label class="admin-field">
          <span>Pinyin</span>
          <input v-model="topicForm.pinyin" type="text" />
        </label>
        <label class="admin-field">
          <span>Mô tả</span>
          <textarea v-model="topicForm.descriptionVi" rows="3"></textarea>
        </label>
        <label class="admin-field">
          <span>Trạng thái</span>
          <select v-model="topicForm.status">
            <option value="draft">Bản nháp</option>
            <option value="published">Đã xuất bản</option>
            <option value="archived">Đã lưu trữ</option>
          </select>
        </label>
        <label class="admin-field">
          <span>Thứ tự</span>
          <input v-model.number="topicForm.sortOrder" type="number" min="0" />
        </label>
        <div class="admin-field">
          <span>Ảnh biểu tượng</span>
          <ImagePicker v-model="topicForm.iconSource" variant="thumb" />
        </div>
        <p v-if="topicNotice" class="admin-action-note admin-action-note--error" role="status">
          {{ topicNotice }}
        </p>
      </div>

      <template #footer>
        <AppButton type="button" variant="secondary" @click="isTopicModalOpen = false">
          Hủy
        </AppButton>
        <AppButton type="button" :disabled="adminCmsStore.isSaving" @click="saveTopic">
          {{ adminCmsStore.isSaving ? 'Đang lưu...' : 'Lưu thay đổi' }}
        </AppButton>
      </template>
    </AppModal>

    <AppModal
      :open="Boolean(pendingTopicAction)"
      :title="pendingTopicAction ? 'Xác nhận thao tác chủ đề?' : 'Thao tác chủ đề'"
      :description="pendingTopicAction ? pendingTopicAction.topic.titleVi : ''"
      @close="pendingTopicAction = null"
    >
      <template #footer>
        <AppButton type="button" variant="secondary" @click="pendingTopicAction = null">
          Hủy
        </AppButton>
        <AppButton type="button" :disabled="adminCmsStore.isSaving" @click="confirmTopicAction">
          {{ adminCmsStore.isSaving ? 'Đang xử lý...' : 'Xác nhận' }}
        </AppButton>
      </template>
    </AppModal>

    <AppModal
      :open="Boolean(pendingTopicDelete)"
      title="Xóa vĩnh viễn chủ đề?"
      :description="pendingTopicDelete?.titleVi || ''"
      @close="closeTopicDeleteModal"
    >
      <p v-if="isInspectingDelete" class="admin-action-note" role="status">
        Đang kiểm tra bài học và ảnh phụ thuộc...
      </p>

      <div v-else-if="topicDeleteInspection" class="admin-form-stack">
        <p v-if="topicDeleteInspection.canDelete" class="admin-action-note">
          Chủ đề đã lưu trữ và không còn dữ liệu phụ thuộc. Thao tác xóa không thể hoàn tác.
        </p>

        <div v-else class="admin-action-note admin-action-note--error" role="alert">
          <strong>Chưa thể xóa chủ đề.</strong>
          <ul>
            <li v-for="blocker in topicDeleteInspection.blockers" :key="blocker.code">
              {{ blocker.message }}
            </li>
          </ul>
        </div>
      </div>

      <template #footer>
        <AppButton type="button" variant="secondary" @click="closeTopicDeleteModal">
          Hủy
        </AppButton>
        <AppButton
          type="button"
          :disabled="isInspectingDelete || !topicDeleteInspection?.canDelete || adminCmsStore.isSaving"
          @click="confirmTopicDelete"
        >
          {{ adminCmsStore.isSaving ? 'Đang xóa...' : 'Xóa vĩnh viễn' }}
        </AppButton>
      </template>
    </AppModal>
  </section>
</template>
