<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import AdminDataTable from '../../components/admin/AdminDataTable.vue'
import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminPagination from '../../components/admin/AdminPagination.vue'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge.vue'
import AdminToolbar from '../../components/admin/AdminToolbar.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppModal from '../../components/ui/AppModal.vue'
import { LEARNING_STATUSES } from '../../constants/learning'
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
const topicFilter = ref('all')
const pendingLessonAction = ref(null)

const columns = [
  { key: 'titleVi', label: 'Bài học' },
  { key: 'topicId', label: 'Chủ đề' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'counts', label: 'Nội dung' },
  { key: 'actions', label: 'Thao tác' },
]

const statusFilters = computed(() => [
  { value: 'all', label: 'Tất cả', active: statusFilter.value === 'all' },
  { value: LEARNING_STATUSES.PUBLISHED, label: 'Đã xuất bản', active: statusFilter.value === LEARNING_STATUSES.PUBLISHED },
  { value: LEARNING_STATUSES.DRAFT, label: 'Bản nháp', active: statusFilter.value === LEARNING_STATUSES.DRAFT },
  { value: LEARNING_STATUSES.ARCHIVED, label: 'Đã lưu trữ', active: statusFilter.value === LEARNING_STATUSES.ARCHIVED },
])

const rows = computed(() => {
  const query = searchValue.value.trim().toLowerCase()
  return adminCmsStore.lessons
    .filter((lesson) => statusFilter.value === 'all' || lesson.contentStatus === statusFilter.value)
    .filter((lesson) => topicFilter.value === 'all' || lesson.topicId === topicFilter.value)
    .filter((lesson) => {
      const text = `${lesson.titleVi} ${lesson.titleHanzi} ${lesson.pinyin}`.toLowerCase()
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

watch([searchValue, statusFilter, topicFilter], resetPage)

function topicLabel(topicId) {
  return adminCmsStore.topicById(topicId)?.titleVi || topicId
}

function requestLessonAction(lesson, action) {
  pendingLessonAction.value = { lesson, action }
}

async function confirmLessonAction() {
  if (!pendingLessonAction.value) return

  const { lesson, action } = pendingLessonAction.value
  try {
    const nextLesson = await adminCmsStore.changeLessonStatus(lesson, action)
    await notificationStore.createLocalOrRemoteNotification({
      recipientUserId: authStore.profile?.uid,
      roleScope: 'admin',
      type: `lesson_${action}`,
      title: `Bài học ${action}`,
      message: nextLesson.titleVi,
      targetRoute: `/admin/lessons/${nextLesson.id}/preview`,
      source: { module: 'admin_cms', entityType: 'lesson', entityId: nextLesson.id },
    })
    toast.success('Đã cập nhật bài học', `${nextLesson.titleVi}: ${nextLesson.contentStatus}`)
    pendingLessonAction.value = null
  } catch (error) {
    const detail = error.validationErrors?.join(' ') || error.message
    toast.error('Không cập nhật được bài học', detail)
  }
}

onMounted(async () => {
  try {
    await Promise.all([
      adminCmsStore.fetchTopics({ includeArchived: true }),
      adminCmsStore.fetchLessons({ includeArchived: true }),
    ])
  } catch (error) {
    toast.error('Không tải được bài học', error.message)
  }
})
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader title="Bài học" description="Quản lý bài học Firestore, xem trước và quy trình xuất bản.">
      <template #actions>
        <RouterLink class="app-button app-button--primary app-button--md" to="/admin/lessons/new">Tạo bài học</RouterLink>
      </template>
    </AdminPageHeader>

    <AdminToolbar
      v-model:search-value="searchValue"
      search-label="Tìm bài học"
      search-placeholder="Tìm tiêu đề, Hanzi hoặc pinyin"
      :filters="statusFilters"
      @filter="statusFilter = $event"
    >
      <label class="admin-field admin-field--inline">
        <span>Chủ đề</span>
        <select v-model="topicFilter">
          <option value="all">Tất cả chủ đề</option>
          <option v-for="topic in adminCmsStore.topics" :key="topic.id" :value="topic.id">{{ topic.titleVi }}</option>
        </select>
      </label>
    </AdminToolbar>

    <p v-if="adminCmsStore.error" class="admin-action-note admin-action-note--error" role="alert">
      {{ adminCmsStore.error }}
    </p>
    <p v-else-if="adminCmsStore.isLoading" class="admin-action-note" role="status">Đang tải bài học...</p>

    <AdminDataTable :columns="columns" :rows="paginatedItems">
      <template #titleVi="{ row }">
        <strong>{{ row.titleVi }}</strong>
        <p>{{ row.titleHanzi }} · {{ row.pinyin }}</p>
      </template>
      <template #topicId="{ row }">{{ topicLabel(row.topicId) }}</template>
      <template #status="{ row }">
        <AdminStatusBadge :status="row.contentStatus" />
      </template>
      <template #counts="{ row }">
        <span>{{ row.vocabularyCount }} từ vựng · {{ row.patternCount }} mẫu câu · {{ row.questionCount }} câu hỏi</span>
      </template>
      <template #actions="{ row }">
        <div class="admin-row-actions">
          <RouterLink :to="`/admin/lessons/${row.id}/edit`">Sửa</RouterLink>
          <RouterLink :to="`/admin/lessons/${row.id}/preview`">Xem trước</RouterLink>
          <button v-if="row.contentStatus !== 'published'" type="button" @click="requestLessonAction(row, 'publish')">
            Xuất bản
          </button>
          <button v-if="row.contentStatus === 'published'" type="button" @click="requestLessonAction(row, 'unpublish')">
            Ngừng xuất bản
          </button>
          <button v-if="row.contentStatus !== 'archived'" type="button" @click="requestLessonAction(row, 'archive')">
            Lưu trữ
          </button>
          <button v-else type="button" @click="requestLessonAction(row, 'unarchive')">Khôi phục</button>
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

    <AppModal
      :open="Boolean(pendingLessonAction)"
      :title="pendingLessonAction ? 'Xác nhận thao tác bài học?' : 'Thao tác bài học'"
      :description="pendingLessonAction ? pendingLessonAction.lesson.titleVi : ''"
      @close="pendingLessonAction = null"
    >
      <template #footer>
        <AppButton type="button" variant="secondary" @click="pendingLessonAction = null">Hủy</AppButton>
        <AppButton type="button" @click="confirmLessonAction">Xác nhận</AppButton>
      </template>
    </AppModal>
  </section>
</template>
