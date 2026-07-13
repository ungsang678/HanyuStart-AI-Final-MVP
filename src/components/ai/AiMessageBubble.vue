<script setup>
import AiStructuredAnswer from './AiStructuredAnswer.vue'

const pandaAvatarSrc = '/assets/icons/ai/ai-tutor-watercolor.png'

defineProps({
  message: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <article
    class="ai-chat-message"
    :class="[
      `ai-chat-message--${message.sender}`,
      { 'ai-chat-message--error': message.status === 'error' },
    ]"
  >
    <span v-if="message.sender === 'assistant'" class="ai-chat-message__avatar">
      <img :src="pandaAvatarSrc" alt="" aria-hidden="true">
    </span>
    <div class="ai-chat-message__body">
      <div v-if="message.isTyping" class="ai-typing-indicator">
        <span>{{ message.content }}{{ message.ellipsis || '…' }}</span>
        <span class="ai-typing-dots"><span>.</span><span>.</span><span>.</span></span>
      </div>
      <AiStructuredAnswer
        v-else-if="message.sender === 'assistant' && message.answer"
        :answer="message.answer"
      />
      <p v-else>{{ message.content }}</p>
    </div>
  </article>
</template>
