<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BookOpen, LayoutDashboard, LogOut, UserCircle } from 'lucide-vue-next'
import { RouterLink, useRouter } from 'vue-router'

import SmartImage from '../image/SmartImage.vue'
import { ASSETS } from '../../constants/assets'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'

const router = useRouter()
const authStore = useAuthStore()
const toast = useToast()
const menuRef = ref(null)
const triggerRef = ref(null)
const dropdownRef = ref(null)
const isOpen = ref(false)
const isLoggingOut = ref(false)
const isMobileViewport = ref(false)
let previousBodyOverflow = ''

const displayName = computed(() => authStore.displayName || 'Tài khoản')
const avatarSource = computed(() => authStore.profile?.avatarSource || {
  type: 'none',
  fallbackPath: ASSETS.placeholders.avatar,
  alt: `${displayName.value} avatar`,
})

function updateViewportMode() {
  isMobileViewport.value = window.matchMedia('(max-width: 760px)').matches
}

function getFocusableItems() {
  return Array.from(dropdownRef.value?.querySelectorAll('a[href], button:not([disabled])') || [])
}

function restoreTriggerFocus() {
  nextTick(() => triggerRef.value?.focus())
}

function closeMenu({ restoreFocus = true } = {}) {
  const wasOpen = isOpen.value
  isOpen.value = false
  if (wasOpen && restoreFocus) restoreTriggerFocus()
}

function toggleMenu() {
  if (isOpen.value) closeMenu({ restoreFocus: false })
  else isOpen.value = true
}

function handleDocumentPointerDown(event) {
  if (!isOpen.value || menuRef.value?.contains(event.target)) return
  closeMenu()
}

function handleDocumentKeydown(event) {
  if (!isOpen.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu()
    return
  }
  if (event.key !== 'Tab' || !isMobileViewport.value) return

  const items = getFocusableItems()
  if (!items.length) return
  const first = items[0]
  const last = items[items.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

async function focusMobileSheet() {
  await nextTick()
  if (isMobileViewport.value) getFocusableItems()[0]?.focus()
}

async function handleLogout() {
  if (isLoggingOut.value) return
  isLoggingOut.value = true
  try {
    await authStore.logout()
    closeMenu({ restoreFocus: false })
    toast.success('Đã đăng xuất', 'Bạn đã rời khỏi tài khoản hiện tại.')
    await router.push('/login')
  } catch (error) {
    toast.error('Không đăng xuất được', error.message)
  } finally {
    isLoggingOut.value = false
  }
}

watch([isOpen, isMobileViewport], ([open, mobile]) => {
  if (open && mobile) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    focusMobileSheet()
    return
  }
  document.body.style.overflow = previousBodyOverflow
})

onMounted(() => {
  updateViewportMode()
  window.addEventListener('resize', updateViewportMode)
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  document.body.style.overflow = previousBodyOverflow
  window.removeEventListener('resize', updateViewportMode)
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<template>
  <div ref="menuRef" class="user-menu">
    <button
      ref="triggerRef"
      class="user-menu__trigger"
      type="button"
      :aria-haspopup="isMobileViewport ? 'dialog' : 'menu'"
      :aria-expanded="isOpen"
      :aria-label="'Mở menu tài khoản của ' + displayName"
      @click="toggleMenu"
    >
      <SmartImage :source="avatarSource" />
      <span>{{ displayName }}</span>
    </button>

    <div v-if="isOpen && isMobileViewport" class="user-menu__backdrop" aria-hidden="true" @click="closeMenu" />

    <section
      v-if="isOpen"
      ref="dropdownRef"
      class="user-menu__dropdown"
      :class="{ 'user-menu__dropdown--sheet': isMobileViewport }"
      :role="isMobileViewport ? 'dialog' : 'menu'"
      :aria-modal="isMobileViewport ? 'true' : undefined"
      aria-label="Menu tài khoản"
    >
      <RouterLink role="menuitem" to="/app/profile" @click="closeMenu({ restoreFocus: false })">
        <UserCircle :size="18" aria-hidden="true" /> Hồ sơ
      </RouterLink>
      <RouterLink role="menuitem" to="/app/home" @click="closeMenu({ restoreFocus: false })">
        <BookOpen :size="18" aria-hidden="true" /> Không gian học
      </RouterLink>
      <RouterLink v-if="authStore.isAdmin" role="menuitem" to="/admin" @click="closeMenu({ restoreFocus: false })">
        <LayoutDashboard :size="18" aria-hidden="true" /> Bảng quản trị
      </RouterLink>
      <button role="menuitem" type="button" :disabled="isLoggingOut" @click="handleLogout">
        <LogOut :size="18" aria-hidden="true" /> {{ isLoggingOut ? 'Đang đăng xuất...' : 'Đăng xuất' }}
      </button>
    </section>
  </div>
</template>