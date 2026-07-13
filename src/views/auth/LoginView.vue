<script setup>
import { reactive, ref } from 'vue'
import { ArrowRight } from 'lucide-vue-next'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import AppButton from '../../components/ui/AppButton.vue'
import AppInput from '../../components/ui/AppInput.vue'
import { AUTH_ROUTES } from '../../constants/auth'
import { ASSETS } from '../../constants/assets'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const toast = useToast()

const form = reactive({
  email: '',
  password: '',
  remember: true,
})

const errors = reactive({
  email: '',
  password: '',
})

const feedback = ref(null)
const isSubmitting = ref(false)

function resetErrors() {
  errors.email = ''
  errors.password = ''
}

function validateForm() {
  resetErrors()

  if (!form.email.trim()) errors.email = 'Vui lòng nhập email.'
  if (!form.password) errors.password = 'Vui lòng nhập mật khẩu.'

  return !errors.email && !errors.password
}

function getRedirectPath() {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
  if (!redirect || !redirect.startsWith('/') || redirect === AUTH_ROUTES.LOGIN) {
    return authStore.homeRouteByRole
  }

  return redirect
}

async function handleSubmit() {
  if (isSubmitting.value) return

  feedback.value = null

  if (!validateForm()) {
    feedback.value = {
      type: 'error',
      message: 'Vui lòng kiểm tra lại thông tin đăng nhập.',
    }
    toast.error('Đăng nhập chưa thành công', 'Email và mật khẩu là bắt buộc.')
    return
  }

  isSubmitting.value = true

  try {
    await authStore.login({
      email: form.email.trim(),
      password: form.password,
      remember: form.remember,
    })

    feedback.value = {
      type: 'success',
      message: 'Đăng nhập thành công.',
    }
    toast.success('Đăng nhập thành công', 'Chào mừng bạn quay lại HanyuStart AI.')
    await router.push(getRedirectPath())
  } catch (error) {
    feedback.value = {
      type: 'error',
      message: error.message,
    }
    toast.error('Đăng nhập chưa thành công', error.message)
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
        <h1>Đăng nhập</h1>
        <p>Tiếp tục hành trình học tiếng Trung cùng HanyuStart AI.</p>
      </div>

      <form class="auth-form" novalidate @submit.prevent="handleSubmit">
        <AppInput
          id="login-email"
          v-model="form.email"
          label="Email"
          type="email"
          autocomplete="email"
          placeholder="learner@example.com"
          :error="errors.email"
          :disabled="isSubmitting"
        />

        <AppInput
          id="login-password"
          v-model="form.password"
          label="Mật khẩu"
          type="password"
          autocomplete="current-password"
          placeholder="Nhập mật khẩu"
          :error="errors.password"
          :disabled="isSubmitting"
        />

        <label class="auth-form__check">
          <input v-model="form.remember" type="checkbox" :disabled="isSubmitting" />
          <span>Ghi nhớ đăng nhập</span>
        </label>

        <div class="auth-form__links">
          <RouterLink class="auth-link" to="/forgot-password">Quên mật khẩu?</RouterLink>
        </div>

        <p
          v-if="feedback"
          class="auth-form__message"
          :class="`auth-form__message--${feedback.type}`"
          role="status"
        >
          {{ feedback.message }}
        </p>

        <AppButton class="auth-form__submit" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập' }}
          <ArrowRight :size="18" aria-hidden="true" />
        </AppButton>
      </form>

      <p class="auth-card__switch">
        Chưa có tài khoản?
        <RouterLink to="/register">Đăng ký</RouterLink>
      </p>
    </div>
  </section>
</template>