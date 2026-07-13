<script setup>
import PronunciationButton from './PronunciationButton.vue'

function formatChinesePinyin(hanzi, pinyin) {
  return pinyin ? `${hanzi} [${pinyin}]` : hanzi
}

defineProps({
  pattern: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <article class="sentence-pattern-card">
    <div class="sentence-pattern-card__head">
      <h3>
        {{ pattern.displayText || formatChinesePinyin(pattern.patternHanzi, pattern.patternPinyin) }}
        <PronunciationButton
          v-if="pattern.patternHanzi"
          :text="pattern.patternHanzi"
          :label="`Phát âm ${pattern.patternHanzi}`"
        />
      </h3>
      <span>{{ pattern.meaningVi }}</span>
    </div>
    <small>{{ pattern.explanationVi }}</small>
    <ul>
      <li v-for="example in pattern.examples" :key="`${example.hanzi}-${example.pinyin}`">
        <strong>
          {{ formatChinesePinyin(example.hanzi, example.pinyin) }}
          <PronunciationButton
            v-if="example.hanzi"
            :text="example.hanzi"
            :label="`Phát âm ví dụ ${example.hanzi}`"
          />
        </strong>
        <em>{{ example.meaningVi }}</em>
      </li>
    </ul>
  </article>
</template>
