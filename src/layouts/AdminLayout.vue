<script setup>
import { computed, ref, watch } from 'vue'
import { Search } from 'lucide-vue-next'
import { RouterLink, RouterView, useRoute } from 'vue-router'

import AdminSidebar from '../components/navigation/AdminSidebar.vue'
import UserMenu from '../components/navigation/UserMenu.vue'
import NotificationBell from '../components/notifications/NotificationBell.vue'

const route = useRoute()

const isSearchOpen = ref(false)
const searchQuery = ref('')

const PAGE_TITLES = [
  { match: (path) => path === '/admin', title: 'Bảng điều khiển' },
  { match: (path) => path.startsWith('/admin/topics'), title: 'Chủ đề' },
  { match: (path) => path.startsWith('/admin/lessons'), title: 'Bài học' },
  { match: (path) => path.startsWith('/admin/users'), title: 'Người dùng' },
  { match: (path) => path.startsWith('/admin/ai-usage'), title: 'Giám sát Hanyu Panda' },
  { match: (path) => path.startsWith('/admin/ai-drafts'), title: 'AI Vocabulary Drafts' },
  {
    match: (path) => path.startsWith('/admin/images') || path === '/admin/assets',
    title: 'Hình ảnh',
  },
]

const SEARCH_OPTIONS = [
  { label: 'Chủ đề', searchKey: 'chủ đề', to: '/admin/topics' },
  { label: 'Bài học', searchKey: 'bài học', to: '/admin/lessons' },
  { label: 'Người dùng', searchKey: 'người dùng', to: '/admin/users' },
  {
    label: 'Giám sát Hanyu Panda',
    searchKey: 'giám sát hanyu panda',
    to: '/admin/ai-usage',
  },
  {
    label: 'AI Vocabulary Drafts',
    searchKey: 'ai vocabulary drafts',
    to: '/admin/ai-drafts',
  },
  { label: 'Hình ảnh', searchKey: 'hình ảnh', to: '/admin/images' },
]

const pageTitle = computed(() => {
  const matchedPage = PAGE_TITLES.find((item) => item.match(route.path))
  return matchedPage?.title || 'Quản trị'
})

const normalizedSearchQuery = computed(() => searchQuery.value.trim().toLocaleLowerCase('vi'))

const searchResults = computed(() => {
  const query = normalizedSearchQuery.value
  return query
    ? SEARCH_OPTIONS.filter((item) => item.searchKey.includes(query))
    : SEARCH_OPTIONS
})

watch(
  () => route.fullPath,
  () => {
    isSearchOpen.value = false
    searchQuery.value = ''
  },
)

function toggleSearch() {
  isSearchOpen.value = !isSearchOpen.value

  if (!isSearchOpen.value) {
    searchQuery.value = ''
  }
}

function closeSearch() {
  isSearchOpen.value = false
  searchQuery.value = ''
}
</script>

<template>
  <div class="admin-layout">
    <AdminSidebar />

    <div class="admin-layout__content">
      <header class="admin-topbar">
        <div class="admin-topbar__title">
          <span>Bảng quản trị</span>
          <strong>{{ pageTitle }}</strong>
        </div>

        <div
          class="admin-topbar__actions"
          aria-label="Thao tác quản trị"
          @keydown.esc="closeSearch"
        >
          <button
            class="icon-button"
            type="button"
            aria-label="Tìm kiếm quản trị"
            aria-controls="admin-search-popover"
            :aria-expanded="isSearchOpen"
            @click="toggleSearch"
          >
            <Search :size="20" aria-hidden="true" />
          </button>

          <NotificationBell role-scope="admin" />
          <UserMenu />

          <section
            v-if="isSearchOpen"
            id="admin-search-popover"
            class="topbar-popover topbar-popover--wide"
            aria-label="Tìm kiếm trong khu vực quản trị"
          >
            <label class="topbar-search">
              <span>Tìm kiếm quản trị</span>
              <input
                v-model.trim="searchQuery"
                type="search"
                inputmode="search"
                autocomplete="off"
                spellcheck="false"
                placeholder="Tìm chủ đề, bài học, người dùng, hình ảnh..."
              />
            </label>

            <div class="topbar-result-list">
              <RouterLink
                v-for="item in searchResults"
                :key="item.to"
                :to="item.to"
                @click="closeSearch"
              >
                {{ item.label }}
              </RouterLink>

              <p v-if="searchResults.length === 0" class="topbar-result-list__empty">
                Không tìm thấy mục quản trị phù hợp.
              </p>
            </div>
          </section>
        </div>
      </header>

      <main class="admin-layout__main">
        <RouterView />
      </main>
    </div>
  </div>
</template>
