import { computed, ref, unref, watch } from 'vue'

export function useClientPagination(source, options = {}) {
  const currentPage = ref(1)
  const pageSize = ref(options.pageSize || 10)
  const items = computed(() => {
    const value = unref(source)
    return Array.isArray(value) ? value : []
  })
  const totalItems = computed(() => items.value.length)
  const pageCount = computed(() => Math.max(1, Math.ceil(totalItems.value / pageSize.value)))
  const paginatedItems = computed(() => {
    const start = (currentPage.value - 1) * pageSize.value
    return items.value.slice(start, start + pageSize.value)
  })

  function setPage(page) {
    currentPage.value = Math.min(Math.max(Number(page) || 1, 1), pageCount.value)
  }

  function resetPage() {
    currentPage.value = 1
  }

  watch([totalItems, pageSize], () => {
    if (currentPage.value > pageCount.value) currentPage.value = pageCount.value
    if (currentPage.value < 1) currentPage.value = 1
  }, { immediate: true })

  return {
    currentPage,
    pageSize,
    totalItems,
    pageCount,
    paginatedItems,
    setPage,
    resetPage,
  }
}
