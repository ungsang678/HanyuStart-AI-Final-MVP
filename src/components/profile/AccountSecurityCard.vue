<script setup>
import {
  CheckCircle2,
  Clock3,
  KeyRound,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-vue-next'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'

import { useToast } from '../../composables/useToast'
import { useAuthStore } from '../../stores/auth.store'
import AppButton from '../ui/AppButton.vue'

const VERIFICATION_COOLDOWN_MS = 60_000
const STORAGE_PREFIX = 'hanyustart:auth:verification-email:last-sent:'

const authStore = useAuthStore()
const toast = useToast()

const now = ref(Date.now())
const lastVerificationSentAt = ref(0)
const isSendingVerification = ref(false)
const isCheckingVerification = ref(false)
const isSendingReset = ref(false)
const notice = ref(null)
let timerId = null

const uid = computed(() => authStore.user?.uid || authStore.profile?.uid || '')
const email = computed(() => authStore.user?.email || authStore.profile?.email || '')
const isVerified = computed(() => Boolean(authStore.user?.emailVerified))
const authProvider = computed(() => authStore.user?.authProvider || authStore.profile?.authProvider || '')
const supportsPasswordEmail = computed(() => !authProvider.value || authProvider.value === 'password')
const storageKey = computed(() => `${STORAGE_PREFIX}${uid.value || 'anonymous'}`)
const cooldownRemainingSeconds = computed(() => {
  const elapsed = now.value - lastVerificationSentAt.value
  return Math.max(0, Math.ceil((VERIFICATION_COOLDOWN_MS - elapsed) / 1000))
})
const canSendVerification = computed(() => (
  Boolean(email.value)
  && !isVerified.value
  && cooldownRemainingSeconds.value === 0
  && !isSendingVerification.value
))

function setNotice(type, message) {
  notice.value = { type, message }
}

function loadCooldown() {
  if (typeof window === 'undefined') return

  const storedValue = Number(window.localStorage.getItem(storageKey.value) || 0)
  lastVerificationSentAt.value = Number.isFinite(storedValue) ? storedValue : 0
  now.value = Date.now()
}

function persistCooldown() {
  const sentAt = Date.now()
  lastVerificationSentAt.value = sentAt
  now.value = sentAt

  if (typeof window !== 'undefined') {
    window.localStorage.setItem(storageKey.value, String(sentAt))
  }
}

async function sendVerificationEmail() {
  if (!canSendVerification.value) return

  isSendingVerification.value = true
  notice.value = null

  try {
    const result = await authStore.resendVerificationEmail()

    if (result?.alreadyVerified) {
      await authStore.refreshCurrentUser()
      setNotice('success', 'Email của bạn đã được xác minh trước đó.')
      return
    }

    persistCooldown()
    const targetEmail = result?.email || email.value
    const message = `Đã gửi email xác minh tới ${targetEmail}. Vui lòng kiểm tra Hộp thư đến và Spam.`
    setNotice('success', message)
    toast.success('Đã gửi email xác minh', message)
  } catch (error) {
    setNotice('error', error.message)
    toast.error('Không gửi được email xác minh', error.message)
  } finally {
    isSendingVerification.value = false
  }
}

async function checkVerificationStatus() {
  if (isCheckingVerification.value) return

  isCheckingVerification.value = true
  notice.value = null

  try {
    const refreshedUser = await authStore.refreshCurrentUser()
    if (refreshedUser?.emailVerified) {
      setNotice('success', 'Email đã được xác minh và đồng bộ vào hồ sơ.')
      toast.success('Email đã xác minh', 'Trạng thái bảo mật đã được cập nhật.')
      return
    }

    setNotice(
      'info',
      'Email chưa được xác minh. Hãy mở liên kết trong thư Firebase rồi kiểm tra lại.',
    )
  } catch (error) {
    setNotice('error', error.message)
    toast.error('Không kiểm tra được trạng thái', error.message)
  } finally {
    isCheckingVerification.value = false
  }
}

async function sendPasswordResetLink() {
  if (isSendingReset.value || !email.value || !supportsPasswordEmail.value) return

  isSendingReset.value = true
  notice.value = null

  try {
    await authStore.requestPasswordReset(email.value)
    const message = `Đã gửi hướng dẫn đặt lại mật khẩu tới ${email.value}.`
    setNotice('success', message)
    toast.success('Đã gửi liên kết đặt lại mật khẩu', 'Vui lòng kiểm tra Hộp thư đến và Spam.')
  } catch (error) {
    setNotice('error', error.message)
    toast.error('Không gửi được liên kết đặt lại mật khẩu', error.message)
  } finally {
    isSendingReset.value = false
  }
}

watch(storageKey, loadCooldown, { immediate: true })

onMounted(() => {
  timerId = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => {
  if (timerId) window.clearInterval(timerId)
})
</script>

<template>
  <section class="account-security-card" aria-labelledby="account-security-title">
    <header class="account-security-card__header">
      <span class="account-security-card__icon" aria-hidden="true">
        <ShieldCheck :size="24" />
      </span>
      <div>
        <p class="app-eyebrow">Bảo mật tài khoản</p>
        <h2 id="account-security-title">Email và khôi phục mật khẩu</h2>
        <p>
          Xác minh email là tùy chọn và không ảnh hưởng đến việc học, Quiz hoặc Practice.
        </p>
      </div>
    </header>

    <div class="account-security-card__summary">
      <div>
        <span>Email đăng nhập</span>
        <strong>{{ email || 'Chưa xác định' }}</strong>
      </div>
      <div>
        <span>Trạng thái</span>
        <strong
          class="account-security-card__status"
          :class="isVerified ? 'account-security-card__status--verified' : 'account-security-card__status--pending'"
        >
          <CheckCircle2 v-if="isVerified" :size="17" aria-hidden="true" />
          <Clock3 v-else :size="17" aria-hidden="true" />
          {{ isVerified ? 'Đã xác minh' : 'Chưa xác minh' }}
        </strong>
      </div>
    </div>

    <p v-if="!isVerified" class="account-security-card__description">
      Email xác minh sẽ được Firebase gửi trực tiếp tới <strong>{{ email }}</strong>.
      Sau khi bấm liên kết trong thư, quay lại đây để kiểm tra trạng thái.
    </p>
    <p v-else class="account-security-card__description account-security-card__description--success">
      Email đã được xác nhận và trạng thái đã được đồng bộ với hồ sơ HanyuStart AI.
    </p>

    <div class="account-security-card__actions">
      <AppButton
        v-if="!isVerified"
        type="button"
        :disabled="!canSendVerification"
        @click="sendVerificationEmail"
      >
        <MailCheck :size="18" aria-hidden="true" />
        <template v-if="isSendingVerification">Đang gửi...</template>
        <template v-else-if="cooldownRemainingSeconds > 0">
          Gửi lại sau {{ cooldownRemainingSeconds }} giây
        </template>
        <template v-else>Gửi email xác minh</template>
      </AppButton>

      <AppButton
        v-if="!isVerified"
        type="button"
        variant="secondary"
        :disabled="isCheckingVerification"
        @click="checkVerificationStatus"
      >
        <RefreshCw :size="18" aria-hidden="true" />
        {{ isCheckingVerification ? 'Đang kiểm tra...' : 'Kiểm tra trạng thái' }}
      </AppButton>

      <AppButton
        v-if="supportsPasswordEmail"
        type="button"
        variant="secondary"
        :disabled="isSendingReset || !email"
        @click="sendPasswordResetLink"
      >
        <KeyRound :size="18" aria-hidden="true" />
        {{ isSendingReset ? 'Đang gửi...' : 'Gửi liên kết đặt lại mật khẩu' }}
      </AppButton>
    </div>

    <p
      v-if="notice"
      class="account-security-card__notice"
      :class="`account-security-card__notice--${notice.type}`"
      role="status"
    >
      {{ notice.message }}
    </p>
  </section>
</template>

<style scoped>
.account-security-card {
  display: grid;
  gap: 1.1rem;
  padding: clamp(1rem, 2vw, 1.4rem);
  border: 1px solid color-mix(in srgb, var(--color-border, #dfe3e8) 82%, transparent);
  border-radius: 1.15rem;
  background:
    radial-gradient(circle at top right, rgb(255 214 10 / 10%), transparent 36%),
    var(--color-surface, #fff);
  box-shadow: 0 12px 32px rgb(18 25 38 / 7%);
}

.account-security-card__header {
  display: flex;
  align-items: flex-start;
  gap: 0.85rem;
}

.account-security-card__header h2 {
  margin: 0.15rem 0 0.35rem;
  font-size: clamp(1.05rem, 2vw, 1.3rem);
}

.account-security-card__header p:last-child,
.account-security-card__description {
  margin: 0;
  color: var(--color-text-muted, #667085);
  line-height: 1.6;
}

.account-security-card__icon {
  display: grid;
  flex: 0 0 2.75rem;
  width: 2.75rem;
  height: 2.75rem;
  place-items: center;
  border-radius: 0.9rem;
  background: rgb(255 214 10 / 18%);
}

.account-security-card__summary {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(12rem, 0.8fr);
  gap: 0.75rem;
}

.account-security-card__summary > div {
  display: grid;
  gap: 0.3rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--color-border, #e5e7eb);
  border-radius: 0.9rem;
  background: color-mix(in srgb, var(--color-surface, #fff) 88%, #f8fafc);
}

.account-security-card__summary span {
  color: var(--color-text-muted, #667085);
  font-size: 0.8rem;
  font-weight: 750;
}

.account-security-card__summary strong {
  overflow-wrap: anywhere;
}

.account-security-card__status {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  width: fit-content;
}

.account-security-card__status--verified,
.account-security-card__description--success {
  color: #087443;
}

.account-security-card__status--pending {
  color: #9a6700;
}

.account-security-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
}

.account-security-card__notice {
  margin: 0;
  padding: 0.8rem 0.95rem;
  border-radius: 0.8rem;
  background: #eef4ff;
  color: #243b75;
  line-height: 1.55;
}

.account-security-card__notice--success {
  background: #ecfdf3;
  color: #087443;
}

.account-security-card__notice--error {
  background: #fef3f2;
  color: #b42318;
}

@media (max-width: 680px) {
  .account-security-card__summary {
    grid-template-columns: 1fr;
  }

  .account-security-card__actions :deep(.app-button) {
    width: 100%;
    justify-content: center;
  }
}
</style>
