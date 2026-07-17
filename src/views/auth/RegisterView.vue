<script setup>
import { reactive, ref } from 'vue'
import { ArrowRight } from 'lucide-vue-next'
import { RouterLink, useRouter } from 'vue-router'

import AppButton from '../../components/ui/AppButton.vue'
import AppInput from '../../components/ui/AppInput.vue'
import { ASSETS } from '../../constants/assets'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'

const router = useRouter()
const authStore = useAuthStore()
const toast = useToast()
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const form = reactive({
  fullName: '',
  email: '',
  password: '',
  confirmPassword: '',
})

const errors = reactive({
  fullName: '',
  email: '',
  password: '',
  confirmPassword: '',
})

const feedback = ref(null)
const isSubmitting = ref(false)

function resetErrors() {
  errors.fullName = ''
  errors.email = ''
  errors.password = ''
  errors.confirmPassword = ''
}

function validateForm() {
  resetErrors()

  if (!form.fullName.trim()) errors.fullName = 'Vui lòng nhập họ tên.'
  if (!form.email.trim()) {
    errors.email = 'Vui lòng nhập email.'
  } else if (!emailPattern.test(form.email.trim())) {
    errors.email = 'Email chưa đúng định dạng.'
  }

  if (!form.password) {
    errors.password = 'Vui lòng nhập mật khẩu.'
  } else if (form.password.length < 6) {
    errors.password = 'Mật khẩu cần có ít nhất 6 ký tự.'
  }

  if (!form.confirmPassword) {
    errors.confirmPassword = 'Vui lòng xác nhận mật khẩu.'
  } else if (form.confirmPassword !== form.password) {
    errors.confirmPassword = 'Mật khẩu xác nhận chưa khớp.'
  }

  return !errors.fullName && !errors.email && !errors.password && !errors.confirmPassword
}

async function handleSubmit() {
  if (isSubmitting.value) return

  feedback.value = null

  if (!validateForm()) {
    feedback.value = {
      type: 'error',
      message: 'Vui lòng kiểm tra lại thông tin đăng ký.',
    }
    toast.error('Đăng ký chưa thành công', 'Vui lòng kiểm tra lại thông tin bắt buộc.')
    return
  }

  isSubmitting.value = true

  try {
    await authStore.register({
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      password: form.password,
    })

    feedback.value = {
      type: 'success',
      message: 'Tài khoản đã được tạo. Bạn có thể bắt đầu học ngay.',
    }
    toast.success('Tài khoản đã được tạo', 'Bạn có thể bắt đầu học ngay và xác minh email sau trong Hồ sơ.')
    await router.push(authStore.homeRouteByRole)
  } catch (error) {
    feedback.value = {
      type: 'error',
      message: error.message,
    }
    toast.error('Đăng ký chưa thành công', error.message)
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <section class="auth-page">
    <div class="auth-card auth-card--wide">
      <img class="auth-card__logo" :src="ASSETS.brand.appIcon" alt="" />
      <div class="auth-card__heading">
        <h1>Đăng ký học ngay</h1>
        <p>Tạo tài khoản để bắt đầu với pinyin, từ vựng và bài học đầu tiên.</p>
      </div>

      <form class="auth-form auth-form--grid" novalidate @submit.prevent="handleSubmit">
        <AppInput
          id="register-full-name"
          v-model="form.fullName"
          label="Họ tên"
          autocomplete="name"
          placeholder="Học viên mới"
          :error="errors.fullName"
          :disabled="isSubmitting"
        />

        <AppInput
          id="register-email"
          v-model="form.email"
          label="Email"
          type="email"
          autocomplete="email"
          placeholder="learner@example.com"
          :error="errors.email"
          :disabled="isSubmitting"
        />

        <AppInput
          id="register-password"
          v-model="form.password"
          label="Mật khẩu"
          type="password"
          autocomplete="new-password"
          placeholder="Tạo mật khẩu"
          :error="errors.password"
          :disabled="isSubmitting"
        />

        <AppInput
          id="register-confirm-password"
          v-model="form.confirmPassword"
          label="Xác nhận mật khẩu"
          type="password"
          autocomplete="new-password"
          placeholder="Nhập lại mật khẩu"
          :error="errors.confirmPassword"
          :disabled="isSubmitting"
        />

        <p
          v-if="feedback"
          class="auth-form__message"
          :class="`auth-form__message--${feedback.type}`"
          role="status"
        >
          {{ feedback.message }}
        </p>

        <AppButton class="auth-form__submit" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? 'Đang tạo...' : 'Tạo tài khoản' }}
          <ArrowRight :size="18" aria-hidden="true" />
        </AppButton>
      </form>

      <p class="auth-card__switch">
        Đã có tài khoản?
        <RouterLink to="/login">Đăng nhập</RouterLink>
      </p>
    </div>
  </section>
</template>