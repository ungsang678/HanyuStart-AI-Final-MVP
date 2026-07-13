<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { Menu, X } from 'lucide-vue-next'
import { RouterLink, useRoute } from 'vue-router'

import { ASSETS } from '../../constants/assets'
import { useAuthStore } from '../../stores/auth.store'
import UserMenu from './UserMenu.vue'

const route = useRoute()
const authStore = useAuthStore()
const isMenuOpen = ref(false)

const navLinks = [
  { label: 'Tính năng', to: { path: '/', hash: '#features' } },
  { label: 'Lộ trình học', to: { path: '/', hash: '#learning-path' } },
  { label: 'Hanyu Panda', to: { path: '/', hash: '#ai-tutor' } },
  { label: 'Bắt đầu', to: { path: '/', hash: '#start' } },
]

const showUserMenu = computed(() => authStore.isAppReady && authStore.isActive)
const workspaceLabel = computed(() => (authStore.isAdmin ? 'Admin' : 'Không gian học'))

async function scrollToHash(hash) {
  if (!hash || route.path !== '/') return

  await nextTick()
  const target = document.querySelector(hash)
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

watch(
  () => route.fullPath,
  () => {
    isMenuOpen.value = false
  },
)
</script>

<template>
  <header class="guest-header">
    <RouterLink class="guest-header__brand" to="/" aria-label="HanyuStart AI">
      <img :src="ASSETS.brand.headerLogo" alt="HanyuStart AI" />
    </RouterLink>

    <button
      class="guest-header__menu"
      type="button"
      :aria-expanded="isMenuOpen"
      aria-controls="guest-navigation"
      aria-label="Mở menu"
      @click="isMenuOpen = !isMenuOpen"
    >
      <Menu v-if="!isMenuOpen" :size="22" aria-hidden="true" />
      <X v-else :size="22" aria-hidden="true" />
    </button>

    <nav
      id="guest-navigation"
      class="guest-header__nav"
      :class="{ 'guest-header__nav--open': isMenuOpen }"
      aria-label="Điều hướng khách"
    >
      <RouterLink
        v-for="link in navLinks"
        :key="link.label"
        :to="link.to"
        @click="scrollToHash(link.to.hash)"
      >
        {{ link.label }}
      </RouterLink>
    </nav>

    <div class="guest-header__actions">
      <template v-if="showUserMenu">
        <RouterLink class="guest-header__workspace" :to="authStore.homeRouteByRole">
          {{ workspaceLabel }}
        </RouterLink>
        <UserMenu />
      </template>
      <template v-else>
        <RouterLink class="guest-header__login" to="/login">Đăng nhập</RouterLink>
        <RouterLink class="app-button app-button--primary app-button--sm" to="/register">
          Đăng ký học ngay
        </RouterLink>
      </template>
    </div>
  </header>
</template>