<script setup>
import AiMessageBubble from './AiMessageBubble.vue'
import AppTextarea from '../ui/AppTextarea.vue'
import AppButton from '../ui/AppButton.vue'

defineProps({
  messages: {
    type: Array,
    required: true,
  },
  modelValue: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:modelValue', 'sendMessage'])
</script>

<template>
  <section class="ai-tutor-panel">
    <div class="ai-tutor-panel__messages" aria-label="Hội thoại Hanyu Panda mẫu">
      <AiMessageBubble v-for="message in messages" :key="message.id" :message="message" />
    </div>

    <div class="ai-tutor-panel__composer">
      <AppTextarea
        id="ai-message"
        label="Nhập câu hỏi"
        :model-value="modelValue"
        placeholder="Ví dụ: Giải thích từ 你好"
        :rows="3"
        @update:model-value="emit('update:modelValue', $event)"
      />
      <AppButton type="button" @click="emit('sendMessage')">Gửi</AppButton>
    </div>
  </section>
</template>
