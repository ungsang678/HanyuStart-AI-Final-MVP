<script setup>
import { computed, onMounted, ref, watch } from 'vue'

import AdminDataTable from '../../components/admin/AdminDataTable.vue'
import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminPagination from '../../components/admin/AdminPagination.vue'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge.vue'
import AdminToolbar from '../../components/admin/AdminToolbar.vue'
import SmartImage from '../../components/image/SmartImage.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppModal from '../../components/ui/AppModal.vue'
import { USER_ROLES, USER_STATUSES } from '../../constants/roles'
import { useClientPagination } from '../../composables/useClientPagination'
import { useToast } from '../../composables/useToast'
import { adminListUsers, adminUpdateUserStatus } from '../../services/firestore/admin-user-service'
import { useAuthStore } from '../../stores/auth.store'
import { useNotificationStore } from '../../stores/notification.store'

const authStore = useAuthStore()
const notificationStore = useNotificationStore()
const toast = useToast()
const searchValue = ref('')
const users = ref([])
const isLoading = ref(false)
const pendingUser = ref(null)
const actionNotice = ref('')
const errorMessage = ref('')

const columns = [
  { key: 'fullName', label: 'Người dùng' },
  { key: 'role', label: 'Vai trò' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'emailVerified', label: 'Email' },
  { key: 'actions', label: 'Thao tác' },
]

const rows = computed(() => {
  const query = searchValue.value.trim().toLowerCase()
  return users.value.filter((user) => {
    const text = `${user.fullName || ''} ${user.email || ''} ${user.role || ''} ${user.status || ''}`.toLowerCase()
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

watch(searchValue, resetPage)

async function loadUsers() {
  isLoading.value = true
  errorMessage.value = ''

  try {
    users.value = await adminListUsers()
  } catch (error) {
    errorMessage.value = error.message || 'Không tải được danh sách người dùng.'
    toast.error('Không tải được người dùng', errorMessage.value)
  } finally {
    isLoading.value = false
  }
}

function roleLabel(role) {
  if (role === USER_ROLES.ADMIN) return 'Admin'
  if (role === USER_ROLES.USER) return 'Học viên'
  return role || 'Không rõ'
}

function emailVerificationLabel(user) {
  return user.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'
}

function getNextStatus(user) {
  return user.status === USER_STATUSES.BLOCKED ? USER_STATUSES.ACTIVE : USER_STATUSES.BLOCKED
}

function requestStatusToggle(user) {
  const nextStatus = getNextStatus(user)
  if (user.uid === authStore.user?.uid && nextStatus === USER_STATUSES.BLOCKED) {
    actionNotice.value = 'Bạn không thể tự khóa tài khoản quản trị đang đăng nhập.'
    toast.warning('Không thể tự khóa', actionNotice.value)
    return
  }

  pendingUser.value = {
    ...user,
    nextStatus,
  }
}

async function toggleStatus() {
  if (!pendingUser.value) return

  const user = pendingUser.value
  isLoading.value = true

  try {
    await adminUpdateUserStatus(user.uid, user.nextStatus)
    await notificationStore.createLocalOrRemoteNotification({
      recipientUserId: user.uid,
      roleScope: 'user',
      type: user.nextStatus === USER_STATUSES.BLOCKED ? 'user_blocked' : 'user_unblocked',
      title: user.nextStatus === USER_STATUSES.BLOCKED ? 'Tài khoản bị giới hạn' : 'Tài khoản đã được mở lại',
      message: user.nextStatus === USER_STATUSES.BLOCKED
        ? 'Tài khoản của bạn tạm thời không thể truy cập khu vực học tập.'
        : 'Tài khoản của bạn đã được kích hoạt lại.',
      targetRoute: '/app/home',
      source: {
        module: 'admin_cms',
        entityType: 'user',
        entityId: user.uid,
      },
    })
    users.value = users.value.map((item) =>
      item.uid === user.uid ? { ...item, status: user.nextStatus } : item,
    )
    actionNotice.value = `${user.fullName || user.email} đã được chuyển sang trạng thái ${user.nextStatus}.`
    toast.success('Đã cập nhật trạng thái', actionNotice.value)
    pendingUser.value = null
  } catch (error) {
    toast.error('Không cập nhật được trạng thái', error.message)
  } finally {
    isLoading.value = false
  }
}

onMounted(loadUsers)
</script>

<template>
  <section class="admin-page">
    <AdminPageHeader
      title="Người dùng"
      description="Quản lý trạng thái tài khoản học viên và quản trị từ Firestore users."
    />
    <AdminToolbar
      v-model:search-value="searchValue"
      search-label="Tìm người dùng"
      search-placeholder="Tìm tên hoặc email"
    />

    <p v-if="errorMessage" class="admin-action-note admin-action-note--error" role="alert">{{ errorMessage }}</p>
    <p v-else-if="isLoading" class="admin-action-note" role="status">Đang tải danh sách người dùng...</p>

    <AdminDataTable :columns="columns" :rows="paginatedItems">
      <template #fullName="{ row }">
        <div class="admin-user-cell">
          <SmartImage :source="row.avatarSource" />
          <div>
            <strong>{{ row.fullName }}</strong>
            <p>{{ row.email }}</p>
          </div>
        </div>
      </template>
      <template #role="{ row }">
        <span class="admin-role-label" :class="`admin-role-label--${row.role || 'unknown'}`">
          {{ roleLabel(row.role) }}
        </span>
      </template>
      <template #status="{ row }">
        <AdminStatusBadge :status="row.status" />
      </template>
      <template #emailVerified="{ row }">
        <span class="admin-email-label" :class="{ 'admin-email-label--verified': row.emailVerified }">
          {{ emailVerificationLabel(row) }}
        </span>
      </template>
      <template #actions="{ row }">
        <div class="admin-row-actions">
          <button type="button" :disabled="isLoading" @click="requestStatusToggle(row)">
            {{ row.status === 'blocked' ? 'Kích hoạt' : 'Chặn' }}
          </button>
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

    <p v-if="actionNotice" class="admin-action-note" role="status">{{ actionNotice }}</p>

    <AppModal
      :open="Boolean(pendingUser)"
      :title="pendingUser?.nextStatus === 'blocked' ? 'Chặn tài khoản?' : 'Kích hoạt tài khoản?'"
      :description="pendingUser ? `Áp dụng trạng thái ${pendingUser.nextStatus} cho ${pendingUser.fullName || pendingUser.email}.` : ''"
      @close="pendingUser = null"
    >
      <template #footer>
        <AppButton type="button" variant="secondary" :disabled="isLoading" @click="pendingUser = null">Hủy</AppButton>
        <AppButton type="button" :disabled="isLoading" @click="toggleStatus">Xác nhận</AppButton>
      </template>
    </AppModal>
  </section>
</template>
