<script setup>
import { computed } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'

const props = defineProps({
  currentPage: {
    type: Number,
    required: true,
  },
  pageCount: {
    type: Number,
    required: true,
  },
  totalItems: {
    type: Number,
    required: true,
  },
  pageSize: {
    type: Number,
    required: true,
  },
  cursorMode: {
    type: Boolean,
    default: false,
  },
  hasPrevious: {
    type: Boolean,
    default: false,
  },
  hasNext: {
    type: Boolean,
    default: false,
  },
  testId: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['page'])

const visiblePages = computed(() => {
  const count = Math.max(props.pageCount, 1)
  const start = Math.max(Math.min(props.currentPage - 2, count - 4), 1)
  return Array.from({ length: Math.min(5, count) }, (_, index) => start + index)
})

const itemRange = computed(() => {
  if (!props.totalItems) return '0'
  const start = (props.currentPage - 1) * props.pageSize + 1
  const end = Math.min(props.currentPage * props.pageSize, props.totalItems)
  return `${start}-${end}`
})
</script>

<template>
  <nav class="admin-pagination" aria-label="Phân trang" :data-testid="testId || undefined">
    <span v-if="cursorMode">Trang {{ currentPage }} · {{ totalItems }} bản ghi</span>
    <span v-else>{{ itemRange }} / {{ totalItems }}</span>
    <div>
      <button
        type="button"
        :disabled="cursorMode ? !hasPrevious : currentPage <= 1"
        aria-label="Trang trước"
        @click="emit('page', currentPage - 1)"
      >
        <ChevronLeft :size="16" aria-hidden="true" />
      </button>
      <button
        v-if="!cursorMode"
        v-for="page in visiblePages"
        :key="page"
        type="button"
        :class="{ 'admin-pagination__page--active': page === currentPage }"
        :aria-current="page === currentPage ? 'page' : undefined"
        @click="emit('page', page)"
      >
        {{ page }}
      </button>
      <button
        type="button"
        :disabled="cursorMode ? !hasNext : currentPage >= pageCount"
        aria-label="Trang sau"
        :data-testid="testId ? `${testId}/next` : undefined"
        @click="emit('page', currentPage + 1)"
      >
        <ChevronRight :size="16" aria-hidden="true" />
      </button>
    </div>
  </nav>
</template>
