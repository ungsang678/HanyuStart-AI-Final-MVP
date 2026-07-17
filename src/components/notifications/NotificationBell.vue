<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Bell } from 'lucide-vue-next'
import { useRouter } from 'vue-router'

import NotificationPopover from './NotificationPopover.vue'
import { formatUnreadNotificationCount, useNotificationStore } from '../../stores/notification.store'
import { useAuthStore } from '../../stores/auth.store'
import { useToast } from '../../composables/useToast'

const props = defineProps({
  roleScope: {
    type: String,
    default: 'user',
  },
})

const router = useRouter()
const authStore = useAuthStore()
const notificationStore = useNotificationStore()
const toast = useToast()
const isOpen = ref(false)
const rootRef = ref(null)
const triggerRef = ref(null)
const popoverPortalRef = ref(null)
const popoverStyle = ref({})
const popoverId = `notification-popover-${props.roleScope}`

const uid = computed(() => (
  authStore.profile?.uid
  || authStore.user?.uid
  || authStore.firebaseUser?.uid
  || ''
))
const visibleNotifications = computed(() => notificationStore.visibleNotifications)
const badgeLabel = computed(() => formatUnreadNotificationCount(notificationStore.unreadCount))
const ariaLabel = computed(() => {
  const count = Number(notificationStore.unreadCount || 0)
  if (!count) return 'Mở thông báo, không có thông báo chưa đọc'
  return `Mở thông báo, ${count > 99 ? 'hơn 99' : count} thông báo chưa đọc`
})

function showMutationError(result) {
  if (result?.ok !== false) return
  toast.showError(result.error || 'Không thể xử lý thông báo lúc này.', {
    title: 'Thông báo chưa được cập nhật',
  })
}

function updatePopoverPosition() {
  if (!isOpen.value || !triggerRef.value || typeof window === 'undefined') return

  const triggerRect = triggerRef.value.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const sideGap = 12
  const popoverWidth = Math.min(380, Math.max(280, viewportWidth - sideGap * 2))
  const preferredLeft = triggerRect.right - popoverWidth
  const left = Math.min(
    Math.max(sideGap, preferredLeft),
    Math.max(sideGap, viewportWidth - popoverWidth - sideGap),
  )
  const top = Math.min(triggerRect.bottom + 10, Math.max(sideGap, viewportHeight - 220))
  const maxHeight = Math.max(200, viewportHeight - top - sideGap)

  popoverStyle.value = {
    position: 'fixed',
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    right: 'auto',
    width: `${Math.round(popoverWidth)}px`,
    maxHeight: `${Math.round(maxHeight)}px`,
    zIndex: 1000,
  }
}

function closePopover({ restoreFocus = true } = {}) {
  if (!isOpen.value) return
  isOpen.value = false
  if (restoreFocus) nextTick(() => triggerRef.value?.focus?.())
}

async function openPopover() {
  notificationStore.clearMutationError()
  isOpen.value = true
  await nextTick()
  updatePopoverPosition()

  // The real-time listener is the main data source. This one-shot sync covers a
  // reconnect window without reloading the whole application.
  if (!notificationStore.isRealtimeConnected) {
    await notificationStore.syncNow({
      uid: uid.value,
      roleScope: props.roleScope,
    })
  }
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
  if (popoverPortalRef.value?.contains(event.target)) return
  closePopover({ restoreFocus: false })
}

function handleDocumentKeydown(event) {
  if (event.key === 'Escape') closePopover()
}

function handleViewportChange() {
  if (isOpen.value) updatePopoverPosition()
}

function setFilter(filter) {
  notificationStore.clearMutationError()
  notificationStore.setFilter(filter)
}

async function openNotification(notification) {
  if (!notification.isRead) {
    const result = await notificationStore.markAsRead(notification.id, {
      uid: uid.value,
      roleScope: props.roleScope,
    })

    if (!result.ok) {
      showMutationError(result)
      return
    }
  }

  closePopover({ restoreFocus: false })
  if (notification.targetRoute) await router.push(notification.targetRoute)
}

async function markAsRead(notification) {
  const result = await notificationStore.markAsRead(notification.id, {
    uid: uid.value,
    roleScope: props.roleScope,
  })
  showMutationError(result)
}

async function deleteNotification(notification) {
  const result = await notificationStore.deleteNotification(notification.id, {
    uid: uid.value,
    roleScope: props.roleScope,
  })
  showMutationError(result)
}

async function markAllAsRead() {
  const result = await notificationStore.markAllAsRead({
    uid: uid.value,
    roleScope: props.roleScope,
  })
  showMutationError(result)
}

watch(
  [uid, () => props.roleScope],
  ([nextUid]) => {
    closePopover({ restoreFocus: false })

    if (!nextUid) {
      notificationStore.stopRealtimeSubscription({ clearData: true })
      return
    }

    notificationStore.startRealtimeSubscription({
      uid: nextUid,
      roleScope: props.roleScope,
      limitCount: 30,
    })
  },
  { immediate: true },
)

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  document.addEventListener('keydown', handleDocumentKeydown)
  window.addEventListener('resize', handleViewportChange)
  window.addEventListener('scroll', handleViewportChange, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  document.removeEventListener('keydown', handleDocumentKeydown)
  window.removeEventListener('resize', handleViewportChange)
  window.removeEventListener('scroll', handleViewportChange, true)
  notificationStore.stopRealtimeSubscription()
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

    <Teleport to="body">
      <div
        v-if="isOpen"
        ref="popoverPortalRef"
        class="notification-bell__portal"
      >
        <NotificationPopover
          :id="popoverId"
          :style="popoverStyle"
          :notifications="visibleNotifications"
          :unread-count="notificationStore.unreadCount"
          :active-filter="notificationStore.activeFilter"
          :is-loading="notificationStore.isLoading"
          :load-error="notificationStore.loadError || notificationStore.realtimeError"
          :mutation-error="notificationStore.mutationError"
          :pending-notification-ids="notificationStore.pendingNotificationIds"
          :is-marking-all="notificationStore.isMarkingAll"
          @filter="setFilter"
          @mark-all-read="markAllAsRead"
          @open="openNotification"
          @read="markAsRead"
          @delete="deleteNotification"
        />
      </div>
    </Teleport>
  </div>
</template>
