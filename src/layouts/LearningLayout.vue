<script setup>
import { computed, ref, watch } from 'vue'
import { Search } from 'lucide-vue-next'
import { RouterLink, RouterView, useRoute } from 'vue-router'

import NotificationBell from '../components/notifications/NotificationBell.vue'
import UserBottomNav from '../components/navigation/UserBottomNav.vue'
import UserMenu from '../components/navigation/UserMenu.vue'
import { ASSETS } from '../constants/assets'

const route = useRoute()
const isSearchOpen = ref(false)
const searchQuery = ref('')

const pageTitle = computed(() => {
  if (route.path === '/app/home') return 'Trang chủ học tập'
  if (route.path.startsWith('/app/lessons')) return 'Bài học'
  if (route.path.startsWith('/app/practice')) return 'Luyện tập'
  if (route.path.startsWith('/app/quiz')) return 'Quiz'
  if (route.path === '/app/progress') return 'Tiến độ'
  if (route.path === '/app/ai') return 'Hanyu Panda'
  if (route.path === '/app/profile') return 'Hồ sơ'
  return 'Không gian học tập'
})

const searchResults = computed(() => {
  const options = [
    { label: 'Bài học chào hỏi', to: '/app/lessons/lesson-greetings-basic' },
    { label: 'Luyện tập chào hỏi', to: '/app/practice/lesson-greetings-basic' },
    { label: 'Tiến độ học tập', to: '/app/progress' },
    { label: 'Hanyu Panda', to: '/app/ai' },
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
  <div class="learning-layout">
    <header class="learning-topbar">
      <RouterLink class="learning-topbar__brand" to="/app/home" aria-label="HanyuStart AI learner home">
        <img :src="ASSETS.brand.headerLogo" alt="HanyuStart AI" />
      </RouterLink>

      <div class="learning-topbar__title">
        <span>Không gian học tập</span>
        <strong>{{ pageTitle }}</strong>
      </div>

      <div class="learning-topbar__actions" aria-label="Tác vụ học tập">
        <button
          class="icon-button"
          type="button"
          aria-label="Tìm kiếm"
          :aria-expanded="isSearchOpen"
          @click="toggleSearch"
        >
          <Search :size="20" aria-hidden="true" />
        </button>
        <NotificationBell role-scope="user" />
        <UserMenu />

        <section v-if="isSearchOpen" class="topbar-popover topbar-popover--wide">
          <label class="topbar-search">
            <span>Tìm kiếm nhanh</span>
            <input v-model="searchQuery" type="search" placeholder="Tìm bài học, luyện tập, tiến độ..." />
          </label>
          <div class="topbar-result-list">
            <RouterLink v-for="item in searchResults" :key="item.to" :to="item.to">
              {{ item.label }}
            </RouterLink>
          </div>
        </section>
      </div>
    </header>

    <main class="learning-layout__main">
      <RouterView />
    </main>

    <UserBottomNav />
  </div>
</template>
