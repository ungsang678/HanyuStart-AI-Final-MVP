import {
  PANDA_VOCABULARY,
  PANDA_HANZI,
  PANDA_GRAMMAR_PATTERNS,
  PANDA_EXAMPLE_SENTENCES,
  PANDA_DIALOGUE_TEMPLATES,
  PANDA_TRANSLATION_PATTERNS,
  PANDA_TOPICS,
  PANDA_DATASET_METADATA,
} from '../data/generated/index.js'

export const PANDA_INTERNAL_KNOWLEDGE = Object.freeze({
  vocabulary: PANDA_VOCABULARY,
  hanzi: PANDA_HANZI,
  grammarPatterns: PANDA_GRAMMAR_PATTERNS,
  exampleSentences: PANDA_EXAMPLE_SENTENCES,
  dialogueTemplates: PANDA_DIALOGUE_TEMPLATES,
  translationPatterns: PANDA_TRANSLATION_PATTERNS,
  topics: PANDA_TOPICS,
  metadata: PANDA_DATASET_METADATA,
})

export function getPandaInternalKnowledge() {
  return PANDA_INTERNAL_KNOWLEDGE
}

export function getPandaDatasetMetadata() {
  return PANDA_DATASET_METADATA
}
