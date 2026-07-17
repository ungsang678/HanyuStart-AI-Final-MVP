<script setup>
defineProps({
  title: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    default: '',
  },
  eyebrow: {
    type: String,
    default: 'QUẢN TRỊ BÀI HỌC',
  },
})
</script>

<template>
  <header class="lesson-editor-header">
    <div class="lesson-editor-header__content">
      <p>{{ eyebrow }}</p>
      <h1>{{ title }}</h1>
      <span v-if="description">{{ description }}</span>
    </div>

    <div v-if="$slots.actions" class="lesson-editor-header__actions">
      <slot name="actions"></slot>
    </div>
  </header>
</template>

<style scoped>
.lesson-editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: clamp(20px, 2.4vw, 30px);
  border: 1px solid #d4e5f4;
  border-radius: 20px;
  background: #fffdf9;
  color: #17395e;
}

.lesson-editor-header__content {
  min-width: 0;
}

.lesson-editor-header__content p {
  margin: 0 0 4px;
  color: #536b83;
  font-size: 0.72rem;
  font-weight: 900;
  letter-spacing: 0.08em;
}

.lesson-editor-header__content h1 {
  margin: 0;
  font-size: clamp(1.65rem, 3vw, 2.35rem);
  line-height: 1.15;
  overflow-wrap: anywhere;
}

.lesson-editor-header__content span {
  display: block;
  margin-top: 7px;
  color: #687b8e;
  line-height: 1.5;
}

.lesson-editor-header__actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}

@media (max-width: 760px) {
  .lesson-editor-header {
    align-items: stretch;
    flex-direction: column;
  }

  .lesson-editor-header__actions {
    justify-content: flex-start;
  }
}
</style>
