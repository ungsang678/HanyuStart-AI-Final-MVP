<script setup>
import { Bot, BookOpen, Image, LayoutDashboard, Users } from 'lucide-vue-next'
import { RouterLink, useRoute } from 'vue-router'

import { ASSETS } from '../../constants/assets'

const route = useRoute()

const adminItems = [
  {
    label: 'Bảng điều khiển',
    to: '/admin',
    icon: LayoutDashboard,
    match: (path) => path === '/admin' || path === '/admin/dashboard',
  },
  { label: 'Chủ đề', to: '/admin/topics', icon: BookOpen, match: (path) => path.startsWith('/admin/topics') },
  { label: 'Bài học', to: '/admin/lessons', icon: BookOpen, match: (path) => path.startsWith('/admin/lessons') },
  { label: 'Người dùng', to: '/admin/users', icon: Users, match: (path) => path.startsWith('/admin/users') },
  { label: 'Giám sát Hanyu Panda', to: '/admin/ai-usage', icon: Bot, match: (path) => path.startsWith('/admin/ai-usage') },
  { label: 'AI Vocabulary Drafts', to: '/admin/ai-drafts', icon: Bot, match: (path) => path.startsWith('/admin/ai-drafts') },
  {
    label: 'Hình ảnh',
    to: '/admin/images',
    icon: Image,
    match: (path) => path.startsWith('/admin/images') || path === '/admin/assets',
  },
]

const isActive = (item) => item.match(route.path)
</script>

<template>
  <aside class="admin-sidebar" aria-label="Điều hướng quản trị">
    <RouterLink class="admin-sidebar__brand" to="/admin" aria-label="HanyuStart AI admin">
      <img :src="ASSETS.brand.headerLogo" alt="HanyuStart AI" />
    </RouterLink>

    <nav class="admin-sidebar__nav">
      <RouterLink
        v-for="item in adminItems"
        :key="item.label"
        class="admin-sidebar__link"
        :class="{ 'admin-sidebar__link--active': isActive(item) }"
        :to="item.to"
        :aria-current="isActive(item) ? 'page' : undefined"
      >
        <component :is="item.icon" :size="18" aria-hidden="true" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>
  </aside>
</template>
