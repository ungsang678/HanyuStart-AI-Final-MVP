<script setup>
import { computed, reactive, ref } from 'vue'
import { KeyRound } from 'lucide-vue-next'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import AppButton from '../../components/ui/AppButton.vue'
import AppInput from '../../components/ui/AppInput.vue'
import { ASSETS } from '../../constants/assets'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'

const route = useRoute()
const router = useRouter()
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

const feedback = ref(null)
const isSubmitting = ref(false)
const resetCode = computed(() => (typeof route.query.oobCode === 'string' ? route.query.oobCode : ''))

function resetErrors() {
  errors.password = ''
  errors.confirmPassword = ''
}

function validateForm() {
  resetErrors()

  if (!resetCode.value) {
    feedback.value = {
      type: 'error',
      message: 'Liên kết đặt lại mật khẩu thiếu mã xác thực từ Firebase.',
    }
    return false
  }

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
  if (isSubmitting.value) return

  feedback.value = null

  if (!validateForm()) {
    toast.error('Chưa cập nhật mật khẩu', 'Vui lòng kiểm tra lại thông tin đặt lại mật khẩu.')
    return
  }

  isSubmitting.value = true

  try {
    await authStore.resetPassword({
      oobCode: resetCode.value,
      password: form.password,
    })
    feedback.value = {
      type: 'success',
      message: 'Mật khẩu đã được cập nhật. Vui lòng đăng nhập lại.',
    }
    toast.success('Đã cập nhật mật khẩu', 'Bạn có thể đăng nhập bằng mật khẩu mới.')
    await router.push('/login')
  } catch (error) {
    feedback.value = {
      type: 'error',
      message: error.message,
    }
    toast.error('Không cập nhật được mật khẩu', error.message)
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <section class="auth-page">
    <div class="auth-card">
      <img class="auth-card__logo" :src="ASSETS.brand.appIcon" alt="" />
      <div class="auth-card__heading">
        <h1>Đặt lại mật khẩu</h1>
        <p>Tạo mật khẩu mới để tiếp tục học với HanyuStart AI.</p>
      </div>

      <p v-if="!resetCode" class="auth-form__message auth-form__message--warning" role="status">
        Vui lòng mở trang này từ liên kết đặt lại mật khẩu trong email Firebase.
      </p>

      <form class="auth-form" novalidate @submit.prevent="handleSubmit">
        <AppInput
          id="reset-password"
          v-model="form.password"
          label="Mật khẩu mới"
          type="password"
          autocomplete="new-password"
          placeholder="Tạo mật khẩu mới"
          :error="errors.password"
          :disabled="isSubmitting || !resetCode"
        />

        <AppInput
          id="reset-confirm-password"
          v-model="form.confirmPassword"
          label="Xác nhận mật khẩu mới"
          type="password"
          autocomplete="new-password"
          placeholder="Nhập lại mật khẩu mới"
          :error="errors.confirmPassword"
          :disabled="isSubmitting || !resetCode"
        />

        <p
          v-if="feedback"
          class="auth-form__message"
          :class="`auth-form__message--${feedback.type}`"
          role="status"
        >
          {{ feedback.message }}
        </p>

        <AppButton class="auth-form__submit" type="submit" :disabled="isSubmitting || !resetCode">
          {{ isSubmitting ? 'Đang cập nhật...' : 'Cập nhật mật khẩu' }}
          <KeyRound :size="18" aria-hidden="true" />
        </AppButton>
      </form>

      <p class="auth-card__switch">
        <RouterLink to="/login">Quay lại đăng nhập</RouterLink>
      </p>
    </div>
  </section>
</template>
