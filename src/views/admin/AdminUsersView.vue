<script setup>
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import { RefreshCw, RotateCcw } from 'lucide-vue-next'

import AdminDataTable from '../../components/admin/AdminDataTable.vue'
import AdminPageHeader from '../../components/admin/AdminPageHeader.vue'
import AdminPagination from '../../components/admin/AdminPagination.vue'
import AdminStatusBadge from '../../components/admin/AdminStatusBadge.vue'
import AdminToolbar from '../../components/admin/AdminToolbar.vue'
import SmartImage from '../../components/image/SmartImage.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppModal from '../../components/ui/AppModal.vue'
import { USER_ROLES, USER_STATUSES } from '../../constants/roles'
import { useToast } from '../../composables/useToast'
import {
  adminListUsersPage,
  adminUpdateUserStatus,
} from '../../services/firestore/admin-user-service'
import { classifyAdminQueryError } from '../../services/firestore/admin-content-utils'
import { useAuthStore } from '../../stores/auth.store'
import { useNotificationStore } from '../../stores/notification.store'

const PAGE_SIZE = 20
const FILTER_DEBOUNCE_MS = 180

const authStore = useAuthStore()
const notificationStore = useNotificationStore()
const toast = useToast()

const searchValue = ref('')
const verificationFilter = ref('')
const statusFilter = ref('')
const roleFilter = ref('')
const providerFilter = ref('')
const users = ref([])
const isInitialLoading = ref(false)
const isRefreshing = ref(false)
const isMutating = ref(false)
const pendingUser = ref(null)
const actionNotice = ref('')
const errorState = ref(null)
const currentPage = ref(1)
const cursorStack = ref([null])
const nextCursor = ref(null)
const hasNext = ref(false)
const totalItems = ref(0)
const isScanCapped = ref(false)
let latestRequestId = 0
let filterTimerId = null

const columns = [
  { key: 'fullName', label: 'Người dùng' },
  { key: 'authProvider', label: 'Đăng nhập' },
  { key: 'lastLoginAt', label: 'Đăng nhập gần nhất' },
  { key: 'role', label: 'Vai trò' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'emailVerified', label: 'Xác minh email' },
  { key: 'actions', label: 'Thao tác' },
]

const rows = computed(() => {
  const search = searchValue.value.trim().toLocaleLowerCase('vi-VN')
  if (!search) return users.value

  return users.value.filter((user) => (
    `${user.fullName || ''} ${user.email || ''} ${user.uid || ''}`
      .toLocaleLowerCase('vi-VN')
      .includes(search)
  ))
})

const serverFilters = computed(() => ({
  verificationState: verificationFilter.value || undefined,
  status: statusFilter.value || undefined,
  role: roleFilter.value || undefined,
  authProvider: providerFilter.value || undefined,
}))

const hasActiveFilters = computed(() => Boolean(
  verificationFilter.value
  || statusFilter.value
  || roleFilter.value
  || providerFilter.value
  || searchValue.value.trim(),
))

const isBusy = computed(() => (
  isInitialLoading.value || isRefreshing.value || isMutating.value
))

function resetPagination() {
  currentPage.value = 1
  cursorStack.value = [null]
  nextCursor.value = null
  hasNext.value = false
}

function clearFilters() {
  searchValue.value = ''
  verificationFilter.value = ''
  statusFilter.value = ''
  roleFilter.value = ''
  providerFilter.value = ''
}

async function loadUsers({ reset = false, forceRefresh = false } = {}) {
  if (reset) resetPagination()

  const requestId = ++latestRequestId
  const hasExistingRows = users.value.length > 0

  if (hasExistingRows) {
    isRefreshing.value = true
  } else {
    isInitialLoading.value = true
  }
  errorState.value = null

  try {
    const page = await adminListUsersPage({
      pageSize: PAGE_SIZE,
      cursor: cursorStack.value[currentPage.value - 1] || null,
      filters: serverFilters.value,
      forceRefresh,
    })

    if (requestId !== latestRequestId) return

    users.value = page.items
    nextCursor.value = page.nextCursor
    hasNext.value = page.hasNext
    totalItems.value = Number(page.totalItems || page.items.length)
    isScanCapped.value = Boolean(page.isCapped)
  } catch (error) {
    if (requestId !== latestRequestId) return

    errorState.value = classifyAdminQueryError(
      error,
      'Không tải được danh sách người dùng.',
    )
  } finally {
    if (requestId === latestRequestId) {
      isInitialLoading.value = false
      isRefreshing.value = false
    }
  }
}

async function changePage(page) {
  if (isRefreshing.value || isInitialLoading.value) return

  if (page === currentPage.value + 1 && hasNext.value && nextCursor.value) {
    cursorStack.value = [...cursorStack.value, nextCursor.value]
    currentPage.value = page
    await loadUsers()
    return
  }

  if (page === currentPage.value - 1 && page >= 1) {
    cursorStack.value = cursorStack.value.slice(0, page)
    currentPage.value = page
    await loadUsers()
  }
}

watch(
  [verificationFilter, statusFilter, roleFilter, providerFilter],
  () => {
    if (filterTimerId) window.clearTimeout(filterTimerId)
    filterTimerId = window.setTimeout(() => {
      void loadUsers({ reset: true })
    }, FILTER_DEBOUNCE_MS)
  },
)

function roleLabel(role) {
  if (role === USER_ROLES.ADMIN) return 'Quản trị viên'
  if (role === USER_ROLES.USER) return 'Học viên'
  return role || 'Không rõ'
}

function providerLabel(provider) {
  if (provider === 'password') return 'Email / mật khẩu'
  if (provider === 'google.com') return 'Google'
  return provider || 'Chưa đồng bộ'
}

function verificationState(user) {
  if (user.verificationState) return user.verificationState
  if (!Object.prototype.hasOwnProperty.call(user, 'emailVerified')) return 'unsynced'
  return user.emailVerified === true ? 'verified' : 'unverified'
}

function verificationLabel(user) {
  const state = verificationState(user)
  if (state === 'verified') return 'Đã xác minh'
  if (state === 'unverified') return 'Chưa xác minh'
  return 'Chưa đồng bộ'
}

function formatDateTime(value) {
  if (!value) return 'Chưa ghi nhận'
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value)
  if (Number.isNaN(date.getTime())) return 'Chưa ghi nhận'

  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

function requestStatusToggle(user) {
  const nextStatus = user.status === USER_STATUSES.BLOCKED
    ? USER_STATUSES.ACTIVE
    : USER_STATUSES.BLOCKED

  if (user.uid === authStore.user?.uid && nextStatus === USER_STATUSES.BLOCKED) {
    actionNotice.value = 'Bạn không thể tự khóa tài khoản quản trị đang đăng nhập.'
    toast.warning('Không thể tự khóa', actionNotice.value)
    return
  }

  pendingUser.value = { ...user, nextStatus }
}

async function toggleStatus() {
  if (!pendingUser.value || isMutating.value) return

  const user = pendingUser.value
  isMutating.value = true

  try {
    await adminUpdateUserStatus(user.uid, user.nextStatus)
    users.value = users.value.map((item) => (
      item.uid === user.uid ? { ...item, status: user.nextStatus } : item
    ))
    pendingUser.value = null
    actionNotice.value = `${user.fullName || user.email} đã chuyển sang trạng thái ${user.nextStatus}.`
    toast.success('Đã cập nhật trạng thái', actionNotice.value)

    try {
      await notificationStore.createLocalOrRemoteNotification({
        recipientUserId: user.uid,
        roleScope: 'user',
        type: user.nextStatus === USER_STATUSES.BLOCKED ? 'user_blocked' : 'user_unblocked',
        title: user.nextStatus === USER_STATUSES.BLOCKED
          ? 'Tài khoản bị giới hạn'
          : 'Tài khoản đã được mở lại',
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
    } catch (notificationError) {
      toast.warning(
        'Trạng thái đã cập nhật',
        `Không gửi được thông báo: ${notificationError?.message || 'lỗi không xác định'}`,
      )
    }
  } catch (error) {
    toast.error('Không cập nhật được trạng thái', error?.message || 'Lỗi không xác định.')
  } finally {
    isMutating.value = false
  }
}

onMounted(() => {
  void loadUsers()
})

onBeforeUnmount(() => {
  latestRequestId += 1
  if (filterTimerId) window.clearTimeout(filterTimerId)
})
</script>

<template>
  <section class="admin-page admin-users-page" data-testid="admin-users-view">
    <AdminPageHeader
      eyebrow="Quản trị hệ thống"
      title="Người dùng"
      description="Quản lý hồ sơ, trạng thái tài khoản và dữ liệu xác thực đã đồng bộ."
    >
      <template #actions>
        <AppButton
          type="button"
          variant="secondary"
          :disabled="isBusy"
          @click="loadUsers({ forceRefresh: true })"
        >
          <RefreshCw :size="17" aria-hidden="true" />
          Làm mới
        </AppButton>
      </template>
    </AdminPageHeader>

    <section class="admin-users-controls" aria-label="Tìm kiếm và bộ lọc người dùng">
      <AdminToolbar
        v-model:search-value="searchValue"
        search-label="Tìm trong trang hiện tại"
        search-placeholder="Tên, email hoặc UID"
      />

      <div class="admin-users-filters">
        <label>
          <span>Xác minh email</span>
          <select
            v-model="verificationFilter"
            data-testid="users-verification-filter"
            class="admin-select"
          >
            <option value="">Tất cả</option>
            <option value="verified">Đã xác minh</option>
            <option value="unverified">Chưa xác minh</option>
            <option value="unsynced">Chưa đồng bộ</option>
          </select>
        </label>

        <label>
          <span>Trạng thái</span>
          <select
            v-model="statusFilter"
            data-testid="users-status-filter"
            class="admin-select"
          >
            <option value="">Tất cả</option>
            <option value="active">Hoạt động</option>
            <option value="blocked">Đã khóa</option>
          </select>
        </label>

        <label>
          <span>Vai trò</span>
          <select
            v-model="roleFilter"
            data-testid="users-role-filter"
            class="admin-select"
          >
            <option value="">Tất cả</option>
            <option value="user">Học viên</option>
            <option value="admin">Quản trị viên</option>
          </select>
        </label>

        <label>
          <span>Nhà cung cấp</span>
          <select
            v-model="providerFilter"
            data-testid="users-provider-filter"
            class="admin-select"
          >
            <option value="">Tất cả</option>
            <option value="password">Email / mật khẩu</option>
            <option value="google.com">Google</option>
            <option value="unsynced">Chưa đồng bộ</option>
          </select>
        </label>

        <AppButton
          type="button"
          variant="secondary"
          :disabled="!hasActiveFilters || isBusy"
          @click="clearFilters"
        >
          <RotateCcw :size="17" aria-hidden="true" />
          Đặt lại
        </AppButton>
      </div>
    </section>

    <div
      v-if="errorState"
      class="admin-users-alert admin-users-alert--error"
      role="alert"
    >
      <div>
        <strong>Không tải được bộ lọc này</strong>
        <p>{{ errorState.message }}</p>
      </div>
      <div class="admin-users-alert__actions">
        <AppButton type="button" variant="secondary" @click="loadUsers({ forceRefresh: true })">
          Thử lại
        </AppButton>
        <AppButton v-if="hasActiveFilters" type="button" variant="secondary" @click="clearFilters">
          Xóa bộ lọc
        </AppButton>
      </div>
    </div>

    <div
      v-if="isScanCapped"
      class="admin-users-alert admin-users-alert--warning"
      role="status"
    >
      Danh sách quản trị đang giới hạn ở 1.000 hồ sơ đầu tiên để bảo vệ hiệu năng.
    </div>

    <p v-if="isInitialLoading" class="admin-users-loading" role="status">
      Đang tải danh sách người dùng...
    </p>

    <div v-else class="admin-users-table-wrap" :aria-busy="isRefreshing ? 'true' : 'false'">
      <div v-if="isRefreshing" class="admin-users-refreshing" role="status">
        <RefreshCw :size="16" aria-hidden="true" />
        Đang cập nhật dữ liệu...
      </div>

      <p v-if="!rows.length && !errorState" class="admin-action-note" role="status">
        Không có người dùng phù hợp bộ lọc hiện tại.
      </p>

      <AdminDataTable v-if="rows.length" :columns="columns" :rows="rows">
        <template #fullName="{ row }">
          <div class="admin-user-cell">
            <SmartImage :source="row.avatarSource" />
            <div>
              <strong>{{ row.fullName || row.email || 'Người dùng' }}</strong>
              <p data-private-email>{{ row.email || 'Chưa có email' }}</p>
              <small>{{ row.uid }}</small>
            </div>
          </div>
        </template>

        <template #authProvider="{ row }">
          {{ providerLabel(row.authProvider) }}
        </template>

        <template #lastLoginAt="{ row }">
          {{ formatDateTime(row.lastLoginAt) }}
        </template>

        <template #role="{ row }">
          <span
            class="admin-role-label"
            :class="`admin-role-label--${row.role || 'unknown'}`"
          >
            {{ roleLabel(row.role) }}
          </span>
        </template>

        <template #status="{ row }">
          <AdminStatusBadge :status="row.status || 'unknown'" />
        </template>

        <template #emailVerified="{ row }">
          <span
            class="admin-email-label"
            :class="`admin-email-label--${verificationState(row)}`"
          >
            {{ verificationLabel(row) }}
          </span>
        </template>

        <template #actions="{ row }">
          <div class="admin-row-actions">
            <button
              type="button"
              :disabled="isMutating"
              @click="requestStatusToggle(row)"
            >
              {{ row.status === 'blocked' ? 'Kích hoạt' : 'Chặn' }}
            </button>
          </div>
        </template>
      </AdminDataTable>
    </div>

    <AdminPagination
      v-if="!isInitialLoading && totalItems > 0"
      test-id="users-pagination"
      cursor-mode
      :current-page="currentPage"
      :page-count="currentPage + (hasNext ? 1 : 0)"
      :total-items="totalItems"
      :page-size="PAGE_SIZE"
      :has-previous="currentPage > 1"
      :has-next="hasNext"
      @page="changePage"
    />

    <p v-if="actionNotice" class="admin-action-note" role="status">
      {{ actionNotice }}
    </p>

    <AppModal
      :open="Boolean(pendingUser)"
      :title="pendingUser?.nextStatus === 'blocked' ? 'Chặn tài khoản?' : 'Kích hoạt tài khoản?'"
      :description="pendingUser ? `Áp dụng trạng thái ${pendingUser.nextStatus} cho ${pendingUser.fullName || pendingUser.email}.` : ''"
      @close="pendingUser = null"
    >
      <template #footer>
        <AppButton
          type="button"
          variant="secondary"
          :disabled="isMutating"
          @click="pendingUser = null"
        >
          Hủy
        </AppButton>
        <AppButton type="button" :disabled="isMutating" @click="toggleStatus">
          {{ isMutating ? 'Đang cập nhật...' : 'Xác nhận' }}
        </AppButton>
      </template>
    </AppModal>
  </section>
</template>

<style scoped>
.admin-users-page {
  gap: 1rem;
}

.admin-users-controls {
  display: grid;
  gap: 0.9rem;
  padding: 1rem;
  border: 1px solid var(--color-border, #e5e7eb);
  border-radius: 1rem;
  background: var(--color-surface, #fff);
  box-shadow: 0 10px 28px rgb(18 25 38 / 5%);
}

.admin-users-controls :deep(.admin-toolbar) {
  padding: 0;
  border: 0;
  box-shadow: none;
}

.admin-users-filters {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr)) auto;
  gap: 0.75rem;
  align-items: end;
}

.admin-users-filters label {
  display: grid;
  gap: 0.4rem;
  color: var(--color-text-muted, #667085);
  font-size: 0.8rem;
  font-weight: 800;
}

.admin-users-filters .admin-select {
  width: 100%;
  min-height: 2.75rem;
  padding: 0 2.25rem 0 0.8rem;
  border: 1px solid var(--color-border, #d0d5dd);
  border-radius: 0.75rem;
  background: var(--color-surface, #fff);
  color: var(--color-text, #101828);
  font: inherit;
  font-weight: 650;
}

.admin-users-filters .admin-select:focus {
  border-color: #8a6f00;
  outline: 3px solid rgb(255 214 10 / 24%);
}

.admin-users-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.9rem 1rem;
  border-radius: 0.9rem;
}

.admin-users-alert strong,
.admin-users-alert p {
  margin: 0;
}

.admin-users-alert p {
  margin-top: 0.25rem;
  line-height: 1.5;
}

.admin-users-alert--error {
  border: 1px solid #fecdca;
  background: #fef3f2;
  color: #b42318;
}

.admin-users-alert--warning {
  border: 1px solid #fedf89;
  background: #fffaeb;
  color: #93370d;
}

.admin-users-alert__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.admin-users-loading {
  margin: 0;
  padding: 2rem;
  border: 1px solid var(--color-border, #e5e7eb);
  border-radius: 1rem;
  background: var(--color-surface, #fff);
  color: var(--color-text-muted, #667085);
  text-align: center;
}

.admin-users-table-wrap {
  position: relative;
  min-width: 0;
}

.admin-users-refreshing {
  position: absolute;
  z-index: 2;
  top: 0.65rem;
  right: 0.75rem;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.65rem;
  border: 1px solid var(--color-border, #d0d5dd);
  border-radius: 999px;
  background: rgb(255 255 255 / 92%);
  color: var(--color-text-muted, #667085);
  font-size: 0.78rem;
  font-weight: 750;
  backdrop-filter: blur(8px);
}

.admin-users-refreshing svg {
  animation: admin-users-spin 0.8s linear infinite;
}

.admin-email-label {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 0.35rem 0.6rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 800;
  white-space: nowrap;
}

.admin-email-label--verified {
  background: #ecfdf3;
  color: #087443;
}

.admin-email-label--unverified {
  background: #fffaeb;
  color: #93370d;
}

.admin-email-label--unsynced {
  background: #f2f4f7;
  color: #475467;
}

@keyframes admin-users-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 1180px) {
  .admin-users-filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .admin-users-filters {
    grid-template-columns: 1fr;
  }

  .admin-users-alert {
    align-items: stretch;
    flex-direction: column;
  }

  .admin-users-alert__actions :deep(.app-button) {
    width: 100%;
    justify-content: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .admin-users-refreshing svg {
    animation: none;
  }
}
</style>
