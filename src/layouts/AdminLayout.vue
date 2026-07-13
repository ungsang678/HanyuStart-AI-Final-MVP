<script setup>
import { computed, ref, watch } from 'vue'
import { Search } from 'lucide-vue-next'
import { RouterLink, RouterView, useRoute } from 'vue-router'

import AdminSidebar from '../components/navigation/AdminSidebar.vue'
import NotificationBell from '../components/notifications/NotificationBell.vue'
import UserMenu from '../components/navigation/UserMenu.vue'

const route = useRoute()
const isSearchOpen = ref(false)
const searchQuery = ref('')

const pageTitle = computed(() => {
  if (route.path === '/admin') return 'Bảng điều khiển'
  if (route.path.startsWith('/admin/topics')) return 'Chủ đề'
  if (route.path.startsWith('/admin/lessons')) return 'Bài học'
  if (route.path.startsWith('/admin/users')) return 'Người dùng'
  if (route.path.startsWith('/admin/ai-usage')) return 'Giám sát Hanyu Panda'
  if (route.path.startsWith('/admin/ai-drafts')) return 'AI Vocabulary Drafts'
  if (route.path.startsWith('/admin/images') || route.path === '/admin/assets') return 'Hình ảnh'
  return 'Quản trị'
})

const searchResults = computed(() => {
  const options = [
    { label: 'Chủ đề', to: '/admin/topics' },
    { label: 'Bài học', to: '/admin/lessons' },
    { label: 'Người dùng', to: '/admin/users' },
    { label: 'Giám sát Hanyu Panda', to: '/admin/ai-usage' },
    { label: 'AI Vocabulary Drafts', to: '/admin/ai-drafts' },
    { label: 'Hình ảnh', to: '/admin/images' },
  ]
  const query = searchQuery.value.trim().toLowerCase()
  return query ? options.filter((item) => item.label.toLowerCase().includes(query)) : options
})

watch(
  () => route.fullPath,
  () => {
    isSearchOpen.value = false
  },
)

function toggleSearch() {
  isSearchOpen.value = !isSearchOpen.value
}
</script>

<template>
  <div class="admin-layout">
    <AdminSidebar />

    <div class="admin-layout__content">
      <header class="admin-topbar">
        <div>
          <span>Bảng quản trị</span>
          <strong>{{ pageTitle }}</strong>
        </div>

        <div class="learning-topbar__actions" aria-label="Admin actions">
          <button
            class="icon-button"
            type="button"
            aria-label="Tìm kiếm quản trị"
            :aria-expanded="isSearchOpen"
            @click="toggleSearch"
          >
            <Search :size="20" aria-hidden="true" />
          </button>
          <NotificationBell role-scope="admin" />
          <UserMenu />

          <section v-if="isSearchOpen" class="topbar-popover topbar-popover--wide">
            <label class="topbar-search">
              <span>Tìm kiếm quản trị</span>
              <input v-model="searchQuery" type="search" placeholder="Tìm chủ đề, bài học, người dùng, hình ảnh..." />
            </label>
            <div class="topbar-result-list">
              <RouterLink v-for="item in searchResults" :key="item.to" :to="item.to">
                {{ item.label }}
              </RouterLink>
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
