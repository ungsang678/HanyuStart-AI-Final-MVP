<script setup>
import { computed, reactive, ref, watch } from 'vue'
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LoaderCircle,
} from 'lucide-vue-next'
import { RouterLink, useRoute } from 'vue-router'

import AppButton from '../../components/ui/AppButton.vue'
import AppInput from '../../components/ui/AppInput.vue'
import { ASSETS } from '../../constants/assets'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'

const route = useRoute()
const authStore = useAuthStore()
const toast = useToast()

const form = reactive({
  password: '',
  confirmPassword: '',
})
const errors = reactive({
  password: '',
  confirmPassword: '',
})
const state = ref('checking')
const stateMessage = ref('Đang kiểm tra tính hợp lệ của liên kết Firebase...')
const targetEmail = ref('')
const isSubmitting = ref(false)
const validationSequence = ref(0)

const resetCode = computed(() => (
  typeof route.query.oobCode === 'string' ? route.query.oobCode.trim() : ''
))
const isReady = computed(() => state.value === 'ready')

function maskEmail(email) {
  const [localPart = '', domain = ''] = String(email || '').split('@')
  if (!localPart || !domain) return email || ''

  const visibleLength = Math.min(2, localPart.length)
  return `${localPart.slice(0, visibleLength)}${'*'.repeat(Math.max(localPart.length - visibleLength, 2))}@${domain}`
}

function resetErrors() {
  errors.password = ''
  errors.confirmPassword = ''
}

function classifyResetCodeError(error) {
  if (error?.code === 'auth/expired-action-code') {
    return {
      state: 'expired',
      message: 'Liên kết đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu một email mới.',
    }
  }

  if (error?.code === 'auth/invalid-action-code') {
    return {
      state: 'invalid',
      message: 'Liên kết không hợp lệ hoặc đã được sử dụng.',
    }
  }

  if (error?.code === 'auth/missing-action-code') {
    return {
      state: 'invalid',
      message: 'Liên kết đặt lại mật khẩu thiếu mã xác thực.',
    }
  }

  return {
    state: 'error',
    message: error?.message || 'Không thể kiểm tra liên kết đặt lại mật khẩu.',
  }
}

async function validateResetLink() {
  const requestId = ++validationSequence.value
  resetErrors()
  targetEmail.value = ''

  if (!resetCode.value) {
    state.value = 'invalid'
    stateMessage.value = 'Vui lòng mở trang này từ liên kết đặt lại mật khẩu trong email Firebase.'
    return
  }

  state.value = 'checking'
  stateMessage.value = 'Đang kiểm tra tính hợp lệ của liên kết Firebase...'

  try {
    const email = await authStore.validatePasswordResetCode(resetCode.value)
    if (requestId !== validationSequence.value) return

    targetEmail.value = email
    state.value = 'ready'
    stateMessage.value = `Liên kết hợp lệ cho tài khoản ${maskEmail(email)}.`
  } catch (error) {
    if (requestId !== validationSequence.value) return

    const result = classifyResetCodeError(error)
    state.value = result.state
    stateMessage.value = result.message
  }
}

function validateForm() {
  resetErrors()

  if (!isReady.value) return false

  if (!form.password) {
    errors.password = 'Vui lòng nhập mật khẩu mới.'
  } else if (form.password.length < 6) {
    errors.password = 'Mật khẩu cần có ít nhất 6 ký tự.'
  }

  if (!form.confirmPassword) {
    errors.confirmPassword = 'Vui lòng xác nhận mật khẩu.'
  } else if (form.confirmPassword !== form.password) {
    errors.confirmPassword = 'Mật khẩu xác nhận chưa khớp.'
  }

  return !errors.password && !errors.confirmPassword
}

async function handleSubmit() {
  if (isSubmitting.value || !isReady.value) return

  if (!validateForm()) return

  isSubmitting.value = true

  try {
    await authStore.resetPassword({
      oobCode: resetCode.value,
      password: form.password,
    })
    state.value = 'success'
    stateMessage.value = 'Mật khẩu đã được cập nhật. Bạn có thể đăng nhập bằng mật khẩu mới.'
    form.password = ''
    form.confirmPassword = ''
    toast.success('Đã cập nhật mật khẩu', 'Mật khẩu mới đã có hiệu lực.')
  } catch (error) {
    const result = classifyResetCodeError(error)
    state.value = result.state
    stateMessage.value = result.message
    toast.error('Không cập nhật được mật khẩu', result.message)
  } finally {
    isSubmitting.value = false
  }
}

watch(resetCode, validateResetLink, { immediate: true })
</script>

<template>
  <section class="auth-page">
    <div class="auth-card reset-password-card">
      <img class="auth-card__logo" :src="ASSETS.brand.appIcon" alt="" />
      <div class="auth-card__heading">
        <h1>Đặt lại mật khẩu</h1>
        <p>Tạo mật khẩu mới để tiếp tục học với HanyuStart AI.</p>
      </div>

      <div
        v-if="state === 'checking'"
        class="reset-password-state reset-password-state--checking"
        role="status"
      >
        <LoaderCircle class="reset-password-state__spinner" :size="24" aria-hidden="true" />
        <p>{{ stateMessage }}</p>
      </div>

      <div
        v-else-if="['invalid', 'expired', 'error'].includes(state)"
        class="reset-password-state reset-password-state--error"
        role="alert"
      >
        <AlertTriangle :size="24" aria-hidden="true" />
        <div>
          <strong>Không thể sử dụng liên kết này</strong>
          <p>{{ stateMessage }}</p>
        </div>
      </div>

      <div
        v-else-if="state === 'success'"
        class="reset-password-state reset-password-state--success"
        role="status"
      >
        <CheckCircle2 :size="24" aria-hidden="true" />
        <div>
          <strong>Đổi mật khẩu thành công</strong>
          <p>{{ stateMessage }}</p>
        </div>
      </div>

      <form v-if="isReady" class="auth-form" novalidate @submit.prevent="handleSubmit">
        <p class="auth-form__message auth-form__message--success" role="status">
          {{ stateMessage }}
        </p>

        <AppInput
          id="reset-password"
          v-model="form.password"
          label="Mật khẩu mới"
          type="password"
          autocomplete="new-password"
          placeholder="Tạo mật khẩu mới"
          :error="errors.password"
          :disabled="isSubmitting"
        />

        <AppInput
          id="reset-confirm-password"
          v-model="form.confirmPassword"
          label="Xác nhận mật khẩu mới"
          type="password"
          autocomplete="new-password"
          placeholder="Nhập lại mật khẩu mới"
          :error="errors.confirmPassword"
          :disabled="isSubmitting"
        />

        <AppButton class="auth-form__submit" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? 'Đang cập nhật...' : 'Cập nhật mật khẩu' }}
          <KeyRound :size="18" aria-hidden="true" />
        </AppButton>
      </form>

      <div v-if="state !== 'checking' && !isReady" class="reset-password-card__actions">
        <AppButton v-if="state === 'success'" to="/login">Đăng nhập</AppButton>
        <AppButton v-else to="/forgot-password">Yêu cầu liên kết mới</AppButton>
      </div>

      <p class="auth-card__switch">
        <RouterLink to="/login">Quay lại đăng nhập</RouterLink>
      </p>
    </div>
  </section>
</template>

<style scoped>
.reset-password-state {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  border-radius: 0.9rem;
  background: #eef4ff;
  color: #243b75;
}

.reset-password-state strong,
.reset-password-state p {
  margin: 0;
}

.reset-password-state p {
  margin-top: 0.2rem;
  line-height: 1.55;
}

.reset-password-state--error {
  background: #fef3f2;
  color: #b42318;
}

.reset-password-state--success {
  background: #ecfdf3;
  color: #087443;
}

.reset-password-state__spinner {
  flex: 0 0 auto;
  animation: reset-password-spin 0.8s linear infinite;
}

.reset-password-card__actions {
  display: grid;
}

@keyframes reset-password-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .reset-password-state__spinner {
    animation: none;
  }
}
</style>
