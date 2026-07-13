<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Bell } from 'lucide-vue-next'
import { useRouter } from 'vue-router'

import NotificationPopover from './NotificationPopover.vue'
import { formatUnreadNotificationCount, useNotificationStore } from '../../stores/notification.store'
import { useAuthStore } from '../../stores/auth.store'

const props = defineProps({
  roleScope: {
    type: String,
    default: 'user',
  },
})

const router = useRouter()
const authStore = useAuthStore()
const notificationStore = useNotificationStore()
const isOpen = ref(false)
const rootRef = ref(null)
const triggerRef = ref(null)
const popoverId = `notification-popover-${props.roleScope}`

const uid = computed(() => authStore.profile?.uid || authStore.user?.uid || '')
const visibleNotifications = computed(() => notificationStore.visibleNotifications)
const badgeLabel = computed(() => formatUnreadNotificationCount(notificationStore.unreadCount))
const ariaLabel = computed(() => {
  const count = Number(notificationStore.unreadCount || 0)
  if (!count) return 'Mở thông báo, không có thông báo chưa đọc'
  return `Mở thông báo, ${count > 99 ? 'hơn 99' : count} thông báo chưa đọc`
})

async function refreshNotifications() {
  try {
    await notificationStore.fetchNotifications({ roleScope: props.roleScope })
  } catch {
    // Store already exposes a normalized error for the popover.
  }
}

async function refreshUnreadCount() {
  await notificationStore.fetchUnreadCount({ roleScope: props.roleScope })
}

function closePopover({ restoreFocus = true } = {}) {
  if (!isOpen.value) return
  isOpen.value = false
  if (restoreFocus) nextTick(() => triggerRef.value?.focus?.())
}

async function openPopover() {
  isOpen.value = true
  await refreshNotifications()
}

async function togglePopover() {
  if (isOpen.value) {
    closePopover()
    return
  }
  await openPopover()
}

function handleDocumentPointerDown(event) {
  if (!isOpen.value) return
  if (rootRef.value?.contains(event.target)) return
  closePopover({ restoreFocus: false })
}

function handleDocumentKeydown(event) {
  if (event.key === 'Escape') closePopover()
}

async function setFilter(filter) {
  notificationStore.setFilter(filter)
  await refreshNotifications()
}

async function openNotification(notification) {
  if (!notification.isRead) {
    await notificationStore.markAsRead(notification.id, { roleScope: props.roleScope })
  }

  closePopover({ restoreFocus: false })
  if (notification.targetRoute) await router.push(notification.targetRoute)
}

async function markAsRead(notification) {
  await notificationStore.markAsRead(notification.id, { roleScope: props.roleScope })
}

async function deleteNotification(notification) {
  await notificationStore.deleteNotification(notification.id, { roleScope: props.roleScope })
}

async function markAllAsRead() {
  await notificationStore.markAllAsRead({ roleScope: props.roleScope })
}

watch(
  [uid, () => props.roleScope],
  () => {
    refreshUnreadCount()
  },
  { immediate: true },
)

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<template>
  <div ref="rootRef" class="notification-bell">
    <button
      ref="triggerRef"
      class="icon-button notification-bell__trigger"
      type="button"
      :aria-label="ariaLabel"
      :aria-expanded="isOpen"
      :aria-controls="isOpen ? popoverId : undefined"
      aria-haspopup="dialog"
      @click="togglePopover"
    >
      <Bell :size="20" aria-hidden="true" />
      <span v-if="badgeLabel" class="notification-bell__badge">
        {{ badgeLabel }}
      </span>
    </button>

    <NotificationPopover
      v-if="isOpen"
      :id="popoverId"
      :notifications="visibleNotifications"
      :unread-count="notificationStore.unreadCount"
      :active-filter="notificationStore.activeFilter"
      :is-loading="notificationStore.isLoading"
      :error="notificationStore.error"
      @filter="setFilter"
      @mark-all-read="markAllAsRead"
      @open="openNotification"
      @read="markAsRead"
      @delete="deleteNotification"
    />
  </div>
</template>