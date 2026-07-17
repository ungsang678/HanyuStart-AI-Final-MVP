<script setup>
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  MailCheck,
} from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AppButton from '../../components/ui/AppButton.vue'
import { ASSETS } from '../../constants/assets'
import { useAuthStore } from '../../stores/auth.store'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const status = ref('processing')
const title = ref('Đang xử lý liên kết')
const message = ref('HanyuStart AI đang kiểm tra yêu cầu từ email Firebase.')

const mode = computed(() => (
  typeof route.query.mode === 'string' ? route.query.mode : ''
))
const oobCode = computed(() => (
  typeof route.query.oobCode === 'string' ? route.query.oobCode : ''
))
const continueUrl = computed(() => (
  typeof route.query.continueUrl === 'string' ? route.query.continueUrl : ''
))
const actionIcon = computed(() => {
  if (status.value === 'success') return CheckCircle2
  if (status.value === 'error') return AlertTriangle
  return LoaderCircle
})
const primaryTarget = computed(() => (
  authStore.isAuthenticated ? '/app/profile' : '/login'
))
const primaryLabel = computed(() => (
  authStore.isAuthenticated ? 'Quay lại Hồ sơ' : 'Đăng nhập'
))

function setSuccess(nextTitle, nextMessage) {
  status.value = 'success'
  title.value = nextTitle
  message.value = nextMessage
}

function setError(nextMessage) {
  status.value = 'error'
  title.value = 'Không xử lý được liên kết'
  message.value = nextMessage
}

function getSafeContinuePath() {
  if (!continueUrl.value || typeof window === 'undefined') return ''

  try {
    const target = new URL(continueUrl.value, window.location.origin)
    if (target.origin !== window.location.origin) return ''
    return `${target.pathname}${target.search}${target.hash}`
  } catch {
    return ''
  }
}

async function handleVerifyEmail() {
  await authStore.applyVerificationCode(oobCode.value)
  setSuccess(
    'Email đã được xác minh',
    'Firebase Authentication đã xác nhận địa chỉ email. Trạng thái hồ sơ cũng đã được đồng bộ khi tài khoản đang đăng nhập.',
  )
}

async function handleRecoverEmail() {
  const result = await authStore.recoverEmail(oobCode.value)
  const restoredEmail = result?.email ? ` ${result.email}` : ''
  setSuccess(
    'Đã khôi phục địa chỉ email',
    `Địa chỉ email${restoredEmail} đã được khôi phục. Bạn nên đặt lại mật khẩu nếu không thực hiện thay đổi trước đó.`,
  )
}

async function handleResetPassword() {
  const query = {
    oobCode: oobCode.value,
  }

  const safeContinuePath = getSafeContinuePath()
  if (safeContinuePath) query.continueUrl = safeContinuePath
  if (typeof route.query.lang === 'string') query.lang = route.query.lang

  await router.replace({
    name: 'reset-password',
    query,
  })
}

onMounted(async () => {
  await authStore.initializeAuthListener()

  if (!oobCode.value) {
    setError('Liên kết thiếu mã xác thực từ Firebase. Vui lòng yêu cầu một email mới.')
    return
  }

  try {
    if (mode.value === 'verifyEmail') {
      await handleVerifyEmail()
      return
    }

    if (mode.value === 'resetPassword') {
      await handleResetPassword()
      return
    }

    if (mode.value === 'recoverEmail') {
      await handleRecoverEmail()
      return
    }

    setError('Loại thao tác email không được hỗ trợ.')
  } catch (error) {
    setError(error.message || 'Liên kết không hợp lệ, đã hết hạn hoặc đã được sử dụng.')
  }
})
</script>

<template>
  <section class="auth-page">
    <div class="auth-card auth-action-card">
      <img class="auth-card__logo" :src="ASSETS.brand.appIcon" alt="" />

      <div
        class="auth-action-card__icon"
        :class="`auth-action-card__icon--${status}`"
        aria-hidden="true"
      >
        <component
          :is="actionIcon"
          :size="30"
          :class="{ 'auth-action-card__spinner': status === 'processing' }"
        />
      </div>

      <div class="auth-card__heading">
        <p class="app-eyebrow">Tác vụ bảo mật</p>
        <h1>{{ title }}</h1>
        <p>{{ message }}</p>
      </div>

      <div v-if="status !== 'processing'" class="auth-action-card__actions">
        <AppButton :to="primaryTarget">
          <MailCheck :size="18" aria-hidden="true" />
          {{ primaryLabel }}
        </AppButton>
        <AppButton v-if="status === 'error'" to="/forgot-password" variant="secondary">
          Yêu cầu liên kết mới
        </AppButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.auth-action-card {
  text-align: center;
}

.auth-action-card__icon {
  display: grid;
  width: 4rem;
  height: 4rem;
  margin: 0 auto;
  place-items: center;
  border-radius: 1.25rem;
  background: #eef4ff;
  color: #3157a4;
}

.auth-action-card__icon--success {
  background: #ecfdf3;
  color: #087443;
}

.auth-action-card__icon--error {
  background: #fef3f2;
  color: #b42318;
}

.auth-action-card__spinner {
  animation: auth-action-spin 0.8s linear infinite;
}

.auth-action-card__actions {
  display: grid;
  gap: 0.65rem;
}

@keyframes auth-action-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .auth-action-card__spinner {
    animation: none;
  }
}
</style>
