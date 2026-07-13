<script setup>
import { RouterView } from 'vue-router'

import GuestHeader from '../components/navigation/GuestHeader.vue'
import { ASSETS } from '../constants/assets'

const footerBackgroundStyle = {
  '--footer-bg': `url(${ASSETS.backgrounds.webBanner})`,
}

const footerColumns = [
  {
    title: 'Sản phẩm',
    links: [
      { label: 'Tính năng', href: '/#features' },
      { label: 'Lộ trình học', href: '/#learning-path' },
      { label: 'Hanyu Panda', href: '/#ai-tutor' },
      { label: 'Bài học mẫu', href: '/' },
    ],
  },
  {
    title: 'Hỗ trợ',
    links: [
      { label: 'Trung tâm trợ giúp', href: '/' },
      { label: 'Hướng dẫn sử dụng', href: '/' },
      { label: 'Câu hỏi thường gặp', href: '/' },
      { label: 'Liên hệ', href: '/' },
    ],
  },
  {
    title: 'Về chúng tôi',
    links: [
      { label: 'Giới thiệu', href: '/' },
      { label: 'Điều khoản sử dụng', href: '/' },
      { label: 'Chính sách bảo mật', href: '/' },
    ],
  },
]
</script>

<template>
  <div class="public-layout">
    <GuestHeader />

    <main class="public-layout__main">
      <RouterView />
    </main>

    <footer class="public-layout__footer" :style="footerBackgroundStyle">
      <div class="public-footer">
        <section class="public-footer__brand" aria-label="HanyuStart AI">
          <img :src="ASSETS.brand.headerLogo" alt="HanyuStart AI" />
          <strong>HanyuStart AI</strong>
          <p>
            Học tiếng Trung cơ bản dễ dàng với trợ giảng AI dành cho người mới bắt đầu.
          </p>
        </section>

        <nav
          v-for="column in footerColumns"
          :key="column.title"
          class="public-footer__column"
          :aria-label="column.title"
        >
          <h2>{{ column.title }}</h2>
          <a v-for="link in column.links" :key="link.label" :href="link.href">{{ link.label }}</a>
        </nav>
      </div>

      <p class="public-footer__copyright">© 2026 HanyuStart AI. All rights reserved.</p>
    </footer>
  </div>
</template>
