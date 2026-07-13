<script setup>
import { reactive, ref } from 'vue'
import { MailCheck } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'

import AppButton from '../../components/ui/AppButton.vue'
import AppInput from '../../components/ui/AppInput.vue'
import { ASSETS } from '../../constants/assets'
import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'

const authStore = useAuthStore()
const toast = useToast()
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const form = reactive({
  email: '',
})

const errors = reactive({
  email: '',
})

const feedback = ref(null)
const isSubmitting = ref(false)

function validateForm() {
  errors.email = ''

  if (!form.email.trim()) {
    errors.email = 'Vui lòng nhập email.'
  } else if (!emailPattern.test(form.email.trim())) {
    errors.email = 'Email chưa đúng định dạng.'
  }

  return !errors.email
}

async function handleSubmit() {
  if (isSubmitting.value) return

  feedback.value = null

  if (!validateForm()) {
    feedback.value = {
      type: 'error',
      message: 'Vui lòng nhập email hợp lệ.',
    }
    toast.error('Chưa gửi được email', 'Vui lòng nhập email hợp lệ.')
    return
  }

  isSubmitting.value = true

  try {
    await authStore.requestPasswordReset(form.email.trim())
    feedback.value = {
      type: 'success',
      message: 'Nếu email tồn tại, hướng dẫn đặt lại mật khẩu sẽ được gửi đến hộp thư của bạn.',
    }
    toast.success('Đã gửi hướng dẫn', 'Vui lòng kiểm tra email để đặt lại mật khẩu.')
  } catch (error) {
    feedback.value = {
      type: 'error',
      message: error.message,
    }
    toast.error('Không gửi được hướng dẫn', error.message)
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
        <h1>Quên mật khẩu</h1>
        <p>Nhập email đã đăng ký để nhận hướng dẫn đặt lại mật khẩu.</p>
      </div>

      <form class="auth-form" novalidate @submit.prevent="handleSubmit">
        <AppInput
          id="forgot-email"
          v-model="form.email"
          label="Email"
          type="email"
          autocomplete="email"
          placeholder="learner@example.com"
          :error="errors.email"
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
          {{ isSubmitting ? 'Đang gửi...' : 'Gửi hướng dẫn' }}
          <MailCheck :size="18" aria-hidden="true" />
        </AppButton>
      </form>

      <p class="auth-card__switch">
        <RouterLink to="/login">Quay lại đăng nhập</RouterLink>
      </p>
    </div>
  </section>
</template>
