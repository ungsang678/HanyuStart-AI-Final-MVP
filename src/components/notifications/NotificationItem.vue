<script setup>
import { computed } from 'vue'
import { Check, Trash2 } from 'lucide-vue-next'

import {
  formatAdminDateTimeMeta,
  getNotificationMessage,
  getNotificationTitle,
  NOTIFICATION_ACTION_LABELS,
} from '../../constants/admin-labels'

const props = defineProps({
  notification: {
    type: Object,
    required: true,
  },
  isPending: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['open', 'read', 'delete'])

const displayTitle = computed(() =>
  props.notification.displayTitle || getNotificationTitle(props.notification),
)

const displayMessage = computed(() =>
  props.notification.displayMessage || getNotificationMessage(props.notification),
)

const displayTime = computed(() =>
  props.notification.displayTime || formatAdminDateTimeMeta(props.notification.createdAt),
)
</script>

<template>
  <article
    class="notification-item"
    :class="{
      'notification-item--unread': !notification.isRead,
      'notification-item--read': notification.isRead,
      'notification-item--pending': isPending,
    }"
    :aria-busy="isPending"
  >
    <button
      class="notification-item__body"
      type="button"
      :disabled="isPending"
      @click="emit('open', notification)"
    >
      <span v-if="!notification.isRead" class="notification-item__dot" aria-hidden="true"></span>
      <span class="notification-item__content">
        <span class="notification-item__title-row">
          <strong class="notification-item__title">{{ displayTitle }}</strong>
          <small v-if="displayTime" class="notification-item__meta">{{ displayTime }}</small>
        </span>
        <p v-if="displayMessage" class="notification-item__message">{{ displayMessage }}</p>
      </span>
    </button>

    <div class="notification-item__actions">
      <button
        v-if="!notification.isRead"
        class="notification-icon-button"
        type="button"
        :disabled="isPending"
        :aria-label="NOTIFICATION_ACTION_LABELS.markRead"
        :title="NOTIFICATION_ACTION_LABELS.markRead"
        @click.stop="emit('read', notification)"
      >
        <Check :size="15" aria-hidden="true" />
      </button>
      <button
        class="notification-icon-button"
        type="button"
        :disabled="isPending"
        :aria-label="NOTIFICATION_ACTION_LABELS.delete"
        :title="NOTIFICATION_ACTION_LABELS.delete"
        @click.stop="emit('delete', notification)"
      >
        <Trash2 :size="15" aria-hidden="true" />
      </button>
    </div>
  </article>
</template>

<style scoped>
.notification-item--pending {
  opacity: 0.68;
}
</style>
