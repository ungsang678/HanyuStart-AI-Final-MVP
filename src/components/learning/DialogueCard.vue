<script setup>
import PronunciationButton from './PronunciationButton.vue'

function formatChinesePinyin(hanzi, pinyin) {
  return pinyin ? `${hanzi} [${pinyin}]` : hanzi
}

defineProps({
  dialogues: {
    type: Array,
    required: true,
  },
})
</script>

<template>
  <article class="dialogue-card">
    <div
      v-for="line in [...dialogues].sort((a, b) => a.sortOrder - b.sortOrder)"
      :key="`${line.speaker}-${line.sortOrder}`"
      class="dialogue-card__line"
    >
      <span>{{ line.speaker }}</span>
      <div>
        <strong>
          {{ line.lineDisplayText || formatChinesePinyin(line.lineHanzi, line.linePinyin) }}
          <PronunciationButton
            v-if="line.lineHanzi"
            :text="line.lineHanzi"
            :label="`Phát âm câu thoại ${line.lineHanzi}`"
          />
        </strong>
        <p>{{ line.lineMeaningVi }}</p>
      </div>
    </div>
  </article>
</template>
