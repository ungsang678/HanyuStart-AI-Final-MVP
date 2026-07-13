<script setup>
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { ASSETS } from '../../constants/assets'

const route = useRoute()

const navItems = [
  {
    label: 'Trang chủ',
    to: '/app/home',
    asset: ASSETS.icons.nav.home,
    match: (path) => path === '/app/home',
  },
  {
    label: 'Bài học',
    to: '/app/lessons',
    asset: ASSETS.icons.nav.lessons,
    match: (path) => path === '/app/lessons' || path.startsWith('/app/lessons/'),
  },
  {
    label: 'Luyện tập',
    to: '/app/practice/lesson-greetings-basic',
    asset: ASSETS.icons.nav.practice,
    match: (path) =>
      path.startsWith('/app/practice/') ||
      path.startsWith('/app/quiz/') ||
      path.startsWith('/app/quiz-results/'),
  },
  {
    label: 'AI',
    to: '/app/ai',
    asset: ASSETS.icons.nav.aiTutor,
    match: (path) => path === '/app/ai',
  },
  {
    label: 'Hồ sơ',
    to: '/app/profile',
    asset: ASSETS.icons.nav.profile,
    match: (path) => path === '/app/profile',
  },
]

const isActive = (item) => item.match(route.path)
const enabledItems = computed(() => navItems)

function useImageFallback(event) {
  event.currentTarget.src = ASSETS.placeholders.image
}
</script>

<template>
  <nav class="user-bottom-nav" aria-label="Điều hướng học tập">
    <RouterLink
      v-for="item in enabledItems"
      :key="item.label"
      class="user-bottom-nav__item"
      :class="{ 'user-bottom-nav__item--active': isActive(item) }"
      :to="item.to"
      :aria-current="isActive(item) ? 'page' : undefined"
    >
      <img :src="item.asset" alt="" aria-hidden="true" @error="useImageFallback" />
      <span>{{ item.label }}</span>
    </RouterLink>
  </nav>
</template>
