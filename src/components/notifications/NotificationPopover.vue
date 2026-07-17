<script setup>
import NotificationItem from './NotificationItem.vue'
import { NOTIFICATION_ACTION_LABELS } from '../../constants/admin-labels'

const props = defineProps({
  id: {
    type: String,
    default: 'notification-popover',
  },
  notifications: {
    type: Array,
    required: true,
  },
  unreadCount: {
    type: Number,
    default: 0,
  },
  activeFilter: {
    type: String,
    default: 'all',
  },
  isLoading: {
    type: Boolean,
    default: false,
  },
  loadError: {
    type: String,
    default: '',
  },
  mutationError: {
    type: String,
    default: '',
  },
  pendingNotificationIds: {
    type: Array,
    default: () => [],
  },
  isMarkingAll: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['filter', 'mark-all-read', 'open', 'read', 'delete'])

function isPending(notificationId) {
  return props.pendingNotificationIds.includes(notificationId)
}
</script>

<template>
  <section :id="id" class="notification-popover" role="dialog" aria-label="Thông báo" tabindex="-1">
    <header class="notification-popover__header">
      <div>
        <h2 class="notification-popover__title">Thông báo</h2>
        <p class="notification-popover__meta">{{ unreadCount }} chưa đọc</p>
      </div>

      <div class="notification-popover__actions">
        <button
          v-if="unreadCount > 0"
          type="button"
          :disabled="isLoading || isMarkingAll"
          :aria-busy="isMarkingAll"
          @click="emit('mark-all-read')"
        >
          {{ isMarkingAll ? 'Đang xử lý...' : NOTIFICATION_ACTION_LABELS.markAllRead }}
        </button>
      </div>
    </header>

    <div class="notification-popover__tabs" role="tablist" aria-label="Lọc thông báo">
      <button
        type="button"
        :class="{ 'is-active': activeFilter === 'all' }"
        :aria-selected="activeFilter === 'all'"
        :disabled="isLoading"
        @click="emit('filter', 'all')"
      >
        {{ NOTIFICATION_ACTION_LABELS.all }}
      </button>
      <button
        type="button"
        :class="{ 'is-active': activeFilter === 'unread' }"
        :aria-selected="activeFilter === 'unread'"
        :disabled="isLoading"
        @click="emit('filter', 'unread')"
      >
        {{ NOTIFICATION_ACTION_LABELS.unread }}
      </button>
    </div>

    <!-- FIX NOTIFICATION UI: mutation errors are inline and never replace rows. -->
    <p
      v-if="mutationError"
      class="notification-popover__alert"
      role="alert"
    >
      {{ mutationError }}
    </p>

    <p
      v-if="loadError && notifications.length > 0"
      class="notification-popover__alert"
      role="alert"
    >
      Không thể làm mới danh sách. Dữ liệu đã tải trước đó vẫn được giữ lại.
    </p>

    <p
      v-if="loadError && notifications.length === 0"
      class="notification-popover__empty"
      role="alert"
    >
      {{ loadError }}
    </p>
    <p
      v-else-if="isLoading && notifications.length === 0"
      class="notification-popover__empty"
      role="status"
    >
      Đang tải thông báo...
    </p>
    <p
      v-else-if="notifications.length === 0"
      class="notification-popover__empty"
    >
      Bạn chưa có thông báo nào.
    </p>

    <div v-if="notifications.length > 0" class="notification-popover__list">
      <NotificationItem
        v-for="notification in notifications"
        :key="notification.id"
        :notification="notification"
        :is-pending="isPending(notification.id)"
        @open="emit('open', $event)"
        @read="emit('read', $event)"
        @delete="emit('delete', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.notification-popover__alert {
  margin: 0.65rem 0.75rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid rgba(185, 28, 28, 0.28);
  border-radius: 0.75rem;
  background: rgba(254, 242, 242, 0.96);
  color: #991b1b;
  font-size: 0.82rem;
  line-height: 1.4;
}
</style>
