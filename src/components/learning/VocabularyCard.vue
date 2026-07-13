<script setup>
import PronunciationButton from './PronunciationButton.vue'

function formatChinesePinyin(hanzi, pinyin) {
  return pinyin ? `${hanzi} [${pinyin}]` : hanzi
}

defineProps({
  vocabulary: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <article class="vocabulary-card">
    <div>
      <strong>
        {{ vocabulary.displayText || formatChinesePinyin(vocabulary.hanzi, vocabulary.pinyin) }}
        <PronunciationButton
          v-if="vocabulary.hanzi"
          :text="vocabulary.hanzi"
          :label="`Phát âm ${vocabulary.hanzi}`"
        />
      </strong>
      <span>{{ vocabulary.meaningVi }}</span>
    </div>
    <small>
      {{ formatChinesePinyin(vocabulary.exampleHanzi, vocabulary.examplePinyin) }}
      <PronunciationButton
        v-if="vocabulary.exampleHanzi"
        :text="vocabulary.exampleHanzi"
        :label="`Phát âm ví dụ ${vocabulary.exampleHanzi}`"
      />
    </small>
    <em>{{ vocabulary.exampleMeaningVi }}</em>
  </article>
</template>
