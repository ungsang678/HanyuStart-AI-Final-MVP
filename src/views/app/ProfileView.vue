<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { LogOut, Save } from 'lucide-vue-next'

import SmartImage from '../../components/image/SmartImage.vue'
import AccountSecurityCard from '../../components/profile/AccountSecurityCard.vue'
import AppButton from '../../components/ui/AppButton.vue'
import AppInput from '../../components/ui/AppInput.vue'
import AppModal from '../../components/ui/AppModal.vue'
import AppTextarea from '../../components/ui/AppTextarea.vue'
import { ASSETS } from '../../constants/assets'
import { useToast } from '../../composables/useToast'
import {
  deleteAvatarFromSource,
  removeUserAvatar,
  uploadUserAvatar,
} from '../../services/rtdb/avatar-service'
import { useAuthStore } from '../../stores/auth.store'

const router = useRouter()
const authStore = useAuthStore()
const toast = useToast()

const isLogoutOpen = ref(false)
const isSaving = ref(false)
const isLoggingOut = ref(false)
const avatarPreviewUrl = ref('')
const avatarFileName = ref('')
const avatarFile = ref(null)
const notice = ref('')

const profileForm = reactive({
  fullName: '',
  email: '',
  learningGoal: '',
  preferredDailyStudyTime: '',
  pronunciationConfidence: '',
})

const currentUid = computed(() => authStore.profile?.uid || authStore.user?.uid || '')

const persistedAvatarSource = computed(() => ({
  ...(authStore.profile?.avatarSource || { type: 'none' }),
  fallbackPath: authStore.profile?.avatarSource?.fallbackPath || ASSETS.placeholders.avatar,
  alt: authStore.profile?.avatarSource?.alt || `Avatar ${profileForm.fullName || 'user'}`,
}))

const avatarSource = computed(() => {
  if (!avatarPreviewUrl.value) return persistedAvatarSource.value

  return {
    type: 'static',
    staticPath: avatarPreviewUrl.value,
    fallbackPath: persistedAvatarSource.value.fallbackPath,
    alt: `Avatar preview ${profileForm.fullName || 'user'}`,
  }
})

watch(
  () => [authStore.profile, authStore.user],
  () => {
    profileForm.fullName = authStore.profile?.fullName || authStore.user?.displayName || ''
    profileForm.email = authStore.profile?.email || authStore.user?.email || ''
    profileForm.learningGoal = authStore.profile?.learningGoal || ''
    profileForm.preferredDailyStudyTime = authStore.profile?.preferredDailyStudyTime ?? ''
    profileForm.pronunciationConfidence = authStore.profile?.pronunciationConfidence || ''
  },
  { immediate: true },
)

function revokeAvatarPreview() {
  if (avatarPreviewUrl.value) URL.revokeObjectURL(avatarPreviewUrl.value)
  avatarPreviewUrl.value = ''
}

function resetSelectedAvatarFile() {
  avatarFile.value = null
  avatarFileName.value = ''
  revokeAvatarPreview()
}

function changeAvatar(event) {
  const [file] = event.target.files || []
  if (!file) return

  revokeAvatarPreview()
  avatarPreviewUrl.value = URL.createObjectURL(file)
  avatarFileName.value = file.name
  avatarFile.value = file
  notice.value = 'Avatar mới đang được xem trước trên thiết bị này.'
}

async function cleanupAvatarSource(source) {
  if (!currentUid.value) return false
  return deleteAvatarFromSource(source, currentUid.value)
}

async function saveProfile() {
  if (isSaving.value) return
  if (!currentUid.value) {
    toast.error('Không lưu được hồ sơ', 'Không xác định được tài khoản hiện tại.')
    return
  }

  isSaving.value = true
  notice.value = ''

  const previousAvatarSource = persistedAvatarSource.value
  let uploadedAvatarSource = null

  try {
    const updates = {
      fullName: profileForm.fullName.trim(),
      learningGoal: profileForm.learningGoal.trim(),
      preferredDailyStudyTime: profileForm.preferredDailyStudyTime,
      pronunciationConfidence: profileForm.pronunciationConfidence.trim(),
    }

    if (avatarFile.value) {
      const uploadResult = await uploadUserAvatar({
        file: avatarFile.value,
        uid: currentUid.value,
        fullName: profileForm.fullName.trim(),
      })
      uploadedAvatarSource = uploadResult.avatarSource
      updates.avatarSource = uploadedAvatarSource
    }

    try {
      await authStore.updateCurrentProfile(updates)
    } catch (profileUpdateError) {
      if (uploadedAvatarSource) {
        await cleanupAvatarSource(uploadedAvatarSource).catch(() => false)
      }
      throw profileUpdateError
    }

    let cleanupFailed = false
    if (uploadedAvatarSource) {
      try {
        await cleanupAvatarSource(previousAvatarSource)
      } catch {
        cleanupFailed = true
      }
    }

    resetSelectedAvatarFile()
    notice.value = cleanupFailed
      ? 'Đã lưu hồ sơ. Avatar cũ sẽ được dọn dẹp ở lần bảo trì tiếp theo.'
      : 'Đã lưu thay đổi hồ sơ.'
    toast.success('Đã lưu hồ sơ', 'Thông tin hồ sơ đã được cập nhật.')
  } catch (error) {
    toast.error('Không lưu được hồ sơ', error.message)
  } finally {
    isSaving.value = false
  }
}

async function removeAvatar() {
  if (isSaving.value) return
  if (!currentUid.value) {
    toast.error('Không gỡ được avatar', 'Không xác định được tài khoản hiện tại.')
    return
  }

  isSaving.value = true
  notice.value = ''
  const previousAvatarSource = persistedAvatarSource.value

  try {
    await authStore.updateCurrentProfile({
      avatarSource: removeUserAvatar(profileForm.fullName.trim()),
    })

    let cleanupFailed = false
    try {
      await cleanupAvatarSource(previousAvatarSource)
    } catch {
      cleanupFailed = true
    }

    resetSelectedAvatarFile()
    notice.value = cleanupFailed
      ? 'Đã gỡ avatar khỏi hồ sơ. Dữ liệu ảnh cũ sẽ được dọn dẹp sau.'
      : 'Đã gỡ avatar. Hồ sơ đang dùng ảnh mặc định.'
    toast.success('Đã gỡ avatar', 'Hồ sơ sẽ dùng ảnh mặc định.')
  } catch (error) {
    toast.error('Không gỡ được avatar', error.message)
  } finally {
    isSaving.value = false
  }
}

async function confirmLogout() {
  if (isLoggingOut.value) return

  isLoggingOut.value = true

  try {
    await authStore.logout()
    toast.success('Đã đăng xuất', 'Bạn đã rời khỏi tài khoản hiện tại.')
    isLogoutOpen.value = false
    await router.push('/login')
  } catch (error) {
    toast.error('Không đăng xuất được', error.message)
  } finally {
    isLoggingOut.value = false
  }
}

onBeforeUnmount(revokeAvatarPreview)
</script>
<template>
  <section class="learner-page profile-view">
    <div class="profile-hero">
      <div class="profile-avatar-control">
        <SmartImage :source="avatarSource" />
        <label class="text-action" for="profile-avatar-input">Đổi ảnh</label>
        <input id="profile-avatar-input" type="file" accept="image/jpeg,image/png,image/webp" @change="changeAvatar" />
        <button class="text-action" type="button" :disabled="isSaving" @click="removeAvatar">Gỡ ảnh</button>
        <small v-if="avatarFileName">{{ avatarFileName }}</small>
      </div>
      <div>
        <p class="app-eyebrow">Hồ sơ học tập</p>
        <h1>{{ profileForm.fullName || 'HanyuStart Learner' }}</h1>
        <p>{{ profileForm.email }}</p>
      </div>
    </div>

    <form class="profile-form" @submit.prevent="saveProfile">
      <AppInput id="profile-name" v-model="profileForm.fullName" label="Họ tên" :disabled="isSaving" />
      <AppInput id="profile-email" v-model="profileForm.email" label="Email" type="email" disabled />
      <AppInput
        id="profile-daily-time"
        v-model="profileForm.preferredDailyStudyTime"
        label="Thời lượng học mỗi ngày"
        type="number"
        min="5"
        max="480"
        step="5"
        inputmode="numeric"
        hint="5-480 phút"
        :disabled="isSaving"
      />
      <AppInput
        id="profile-pronunciation"
        v-model="profileForm.pronunciationConfidence"
        label="Tự tin phát âm"
        :disabled="isSaving"
      />
      <AppTextarea
        id="profile-goal"
        v-model="profileForm.learningGoal"
        label="Mục tiêu học tập"
        :rows="3"
      />

      <div class="profile-actions">
        <AppButton type="submit" :disabled="isSaving">
          <Save :size="18" aria-hidden="true" />
          {{ isSaving ? 'Đang lưu...' : 'Lưu thay đổi' }}
        </AppButton>
        <AppButton type="button" variant="secondary" :disabled="isSaving" @click="isLogoutOpen = true">
          <LogOut :size="18" aria-hidden="true" />
          Đăng xuất
        </AppButton>
      </div>

      <p v-if="notice" class="profile-note" role="status">{{ notice }}</p>
    </form>

    <AccountSecurityCard />

    <AppModal
      :open="isLogoutOpen"
      title="Đăng xuất khỏi tài khoản?"
      description="Bạn sẽ quay lại màn hình đăng nhập."
      @close="isLogoutOpen = false"
    >
      <template #footer>
        <AppButton type="button" variant="secondary" :disabled="isLoggingOut" @click="isLogoutOpen = false">
          Hủy
        </AppButton>
        <AppButton type="button" :disabled="isLoggingOut" @click="confirmLogout">
          {{ isLoggingOut ? 'Đang đăng xuất...' : 'Đăng xuất' }}
        </AppButton>
      </template>
    </AppModal>
  </section>
</template>
