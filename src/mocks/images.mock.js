import { ASSETS } from '../constants/assets.js'

const source = (staticPath, alt) => ({
  type: 'static',
  staticPath,
  fallbackPath: ASSETS.placeholders.image,
  alt,
})

export const imageFilters = {
  types: ['topic', 'lesson_cover', 'inline', 'question', 'static_preset'],
  statuses: ['active', 'archived'],
}

export const imageLibraryItems = [
  {
    imageId: 'img-greeting-cover',
    imageType: 'lesson_cover',
    title: 'Greeting lesson cover',
    status: 'active',
    usageCount: 3,
    createdAt: '2026-07-01',
    updatedAt: '2026-07-05',
    meta: { owner: 'content', sizeLabel: 'Watercolor icon', altText: 'Minh họa bài chào hỏi' },
    source: source(ASSETS.icons.learning.dialogue, 'Minh họa bài chào hỏi'),
  },
  {
    imageId: 'img-topic-numbers',
    imageType: 'topic',
    title: 'Numbers topic icon',
    status: 'active',
    usageCount: 2,
    createdAt: '2026-07-01',
    updatedAt: '2026-07-04',
    meta: { owner: 'content', sizeLabel: 'Icon', altText: 'Minh họa chủ đề số đếm' },
    source: source(ASSETS.icons.learning.pinyin, 'Minh họa chủ đề số đếm'),
  },
  {
    imageId: 'img-ai-tutor-inline',
    imageType: 'inline',
    title: 'AI Tutor inline helper',
    status: 'active',
    usageCount: 4,
    createdAt: '2026-07-02',
    updatedAt: '2026-07-05',
    meta: { owner: 'product', sizeLabel: 'Mascot', altText: 'Panda AI Tutor' },
    source: source(ASSETS.illustrations.mascotPandaTutor, 'Panda AI Tutor'),
  },
  {
    imageId: 'img-question-listening',
    imageType: 'question',
    title: 'Listening choice question icon',
    status: 'active',
    usageCount: 1,
    createdAt: '2026-07-03',
    updatedAt: '2026-07-03',
    meta: { owner: 'quiz', sizeLabel: 'Icon', altText: 'Minh họa câu hỏi nghe' },
    source: source(ASSETS.icons.practice.listeningChoice, 'Minh họa câu hỏi nghe'),
  },
  {
    imageId: 'img-archived-foundation',
    imageType: 'static_preset',
    title: 'Foundation board preset',
    status: 'archived',
    usageCount: 0,
    createdAt: '2026-06-28',
    updatedAt: '2026-07-01',
    meta: { owner: 'system', sizeLabel: '16:9', altText: 'Foundation board preset' },
    source: source(ASSETS.illustrations.foundationBoard, 'Foundation board preset'),
  },
]

export const imageUsageExamples = [
  {
    id: 'usage-001',
    imageId: 'img-greeting-cover',
    targetType: 'lesson cover',
    targetTitle: 'Chào hỏi cơ bản',
    route: '/admin/lessons/lesson-greetings-basic/edit',
  },
  {
    id: 'usage-002',
    imageId: 'img-greeting-cover',
    targetType: 'inline image',
    targetTitle: 'Lesson intro card',
    route: '/admin/lessons/lesson-greetings-basic/preview',
  },
  {
    id: 'usage-003',
    imageId: 'img-greeting-cover',
    targetType: 'question',
    targetTitle: 'Practice greeting choice',
    route: '/admin/lessons/lesson-greetings-basic/edit',
  },
]

export const imageDetail = imageLibraryItems[0]

export const imageVariantInfo = [
  { label: 'Original', value: 'Static asset' },
  { label: 'Fallback', value: 'Placeholder image' },
  { label: 'Future storage', value: 'Remote image path will be added in a later integration phase' },
]

export const staticPresetOptions = [
  { label: 'Lesson icon', source: source(ASSETS.icons.learning.lesson, 'Lesson icon preset') },
  { label: 'AI tutor', source: source(ASSETS.icons.ai.tutor, 'AI tutor preset') },
  { label: 'Quiz result', source: source(ASSETS.icons.quiz.result, 'Quiz result preset') },
]

export function getImageById(imageId) {
  return imageLibraryItems.find((image) => image.imageId === imageId) || imageLibraryItems[0]
}

export function getImageUsages(imageId) {
  return imageUsageExamples.filter((usage) => usage.imageId === imageId)
}
