<script setup>
import { computed, ref } from 'vue'
import { Volume2 } from 'lucide-vue-next'

import { speakChinese } from '../../services/learning/pronunciation-service'

const props = defineProps({
  text: {
    type: String,
    required: true,
  },
  lang: {
    type: String,
    default: 'zh-CN',
  },
  label: {
    type: String,
    default: '',
  },
  size: {
    type: String,
    default: 'sm',
    validator: (value) => ['sm', 'md'].includes(value),
  },
  variant: {
    type: String,
    default: 'icon',
    validator: (value) => ['icon', 'button'].includes(value),
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  debugLabel: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['started', 'ended', 'error', 'no-voice', 'status'])

const status = ref('idle')
const errorMessage = ref('')

const ariaLabel = computed(() => props.label || `Phát âm ${props.text}`)
const showText = computed(() => props.variant === 'button')
const isBusy = computed(() => status.value === 'loading' || status.value === 'speaking')
const isDisabled = computed(() => props.disabled || !props.text || isBusy.value)
const buttonText = computed(() => {
  if (status.value === 'loading') return 'Đang chuẩn bị...'
  if (status.value === 'speaking') return 'Đang phát...'
  return props.label || 'Phát âm'
})

function emitStatus(type, payload = {}) {
  emit('status', {
    type,
    text: payload.text || props.text,
    error: payload.error || null,
  })
}

function resetTransientStatus() {
  window.setTimeout(() => {
    if (status.value === 'success') status.value = 'idle'
  }, 1200)
}

async function playAudio() {
  if (isDisabled.value) return

  errorMessage.value = ''
  status.value = 'loading'
  emitStatus('loading')

  try {
    await speakChinese(props.text, {
      lang: props.lang,
      debugLabel: props.debugLabel || props.text,
      onStatus: (event) => {
        if (event.status === 'loading_voices') {
          status.value = 'loading'
          emitStatus('loading', { text: event.text })
          return
        }

        if (event.status === 'speaking') {
          status.value = 'speaking'
          emit('started', { text: event.text, voice: event.voice })
          emitStatus('speaking', { text: event.text })
          return
        }

        if (event.status === 'ended') {
          status.value = 'success'
          emit('ended', { text: event.text, voice: event.voice })
          emitStatus('ended', { text: event.text })
          resetTransientStatus()
          return
        }

        if (event.status === 'no_voice') {
          status.value = 'noVoice'
          errorMessage.value = 'Thiết bị chưa có giọng đọc tiếng Trung.'
          emit('no-voice', { text: event.text || props.text, error: event })
          emitStatus('noVoice', { text: event.text, error: event })
          return
        }

        if (event.status === 'error') {
          status.value = 'error'
          errorMessage.value = 'Không thể phát âm lúc này.'
          emit('error', { text: event.text || props.text, error: event })
          emitStatus('error', { text: event.text, error: event })
        }
      },
    })
  } catch (error) {
    if (error.code === 'CANCELLED') {
      status.value = 'idle'
      return
    }

    if (error.code === 'NO_CHINESE_VOICE') {
      status.value = 'noVoice'
      errorMessage.value = 'Thiết bị chưa có giọng đọc tiếng Trung.'
      emit('no-voice', { text: props.text, error })
      emitStatus('noVoice', { error })
      return
    }

    status.value = 'error'
    errorMessage.value = error.code === 'NO_SPEAKABLE_TEXT'
      ? 'Câu này chưa có nội dung tiếng Trung để phát âm.'
      : 'Không thể phát âm lúc này.'
    emit('error', { text: props.text, error })
    emitStatus('error', { error })
  }
}
</script>

<template>
  <span class="pronunciation-control" :class="`pronunciation-control--${variant}`">
    <button
      class="pronunciation-button"
      :class="[
        `pronunciation-button--${variant}`,
        `pronunciation-button--${size}`,
        `pronunciation-button--${status}`,
      ]"
      type="button"
      :aria-label="ariaLabel"
      :title="ariaLabel"
      :disabled="isDisabled"
      @click="playAudio"
    >
      <Volume2 :size="18" aria-hidden="true" />
      <span v-if="showText">{{ buttonText }}</span>
    </button>
    <small v-if="errorMessage" class="pronunciation-control__error">{{ errorMessage }}</small>
  </span>
</template>
