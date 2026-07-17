import assert from 'node:assert/strict'
import fs from 'node:fs'

import {
  buildLessonDeleteInspection,
  buildTopicDeleteInspection,
  filterPublishedLessons,
  filterPublishedTopics,
} from '../src/services/firestore/admin-topic-lesson-lifecycle.js'

const topics = [
  { id: 'topic-published', status: 'published' },
  { id: 'topic-draft', status: 'draft' },
  { id: 'topic-archived', status: 'archived' },
]

const lessons = [
  { id: 'lesson-published', status: 'published', contentStatus: 'published' },
  { id: 'lesson-draft', status: 'draft', contentStatus: 'draft' },
  { id: 'lesson-archived', status: 'archived', contentStatus: 'archived' },
]

assert.deepEqual(
  filterPublishedTopics(topics).map((topic) => topic.id),
  ['topic-published'],
)
assert.deepEqual(
  filterPublishedLessons(lessons).map((lesson) => lesson.id),
  ['lesson-published'],
)

const topicNotArchived = buildTopicDeleteInspection({
  topic: topics[0],
})
assert.equal(topicNotArchived.canDelete, false)
assert.equal(topicNotArchived.blockers[0].code, 'topic_not_archived')

const topicWithDependencies = buildTopicDeleteInspection({
  topic: topics[2],
  lessonCount: 2,
  imageDependencies: [{ imageId: 'image-1' }],
})
assert.equal(topicWithDependencies.canDelete, false)
assert.deepEqual(
  topicWithDependencies.blockers.map((item) => item.code),
  ['topic_has_lessons', 'topic_has_image_reference'],
)

const deletableTopic = buildTopicDeleteInspection({
  topic: topics[2],
})
assert.equal(deletableTopic.canDelete, true)

const lessonNotArchived = buildLessonDeleteInspection({
  lesson: lessons[0],
})
assert.equal(lessonNotArchived.canDelete, false)
assert.equal(lessonNotArchived.blockers[0].code, 'lesson_not_archived')

const lessonWithDependencies = buildLessonDeleteInspection({
  lesson: lessons[2],
  counts: {
    vocabularies: 3,
    sentencePatterns: 1,
    dialogues: 2,
    practiceQuestions: 4,
  },
  imageDependencies: [{ imageId: 'image-2' }],
})
assert.equal(lessonWithDependencies.canDelete, false)
assert.deepEqual(
  lessonWithDependencies.blockers.map((item) => item.code),
  ['lesson_has_content', 'lesson_has_image_reference'],
)
assert.equal(lessonWithDependencies.blockers[0].count, 10)

const deletableLesson = buildLessonDeleteInspection({
  lesson: lessons[2],
})
assert.equal(deletableLesson.canDelete, true)

const draftsViewSource = fs.readFileSync(
  'src/views/admin/AdminAiDraftsView.vue',
  'utf8',
)
const publishServiceSource = fs.readFileSync(
  'src/services/firestore/ai-vocabulary-draft-service.js',
  'utf8',
)
const rulesSource = fs.readFileSync('firestore.rules', 'utf8')

assert.match(draftsViewSource, /v-for="topic in publishedTopics"/)
assert.doesNotMatch(draftsViewSource, /v-for="topic in adminCmsStore\.topics"/)
assert.match(draftsViewSource, /filterPublishedLessons/)
assert.match(publishServiceSource, /Target topic must be published/)
assert.match(publishServiceSource, /target_topic_lesson_mismatch/)
assert.match(rulesSource, /resource\.data\.status == 'archived'/)
assert.match(rulesSource, /parentLessonAllowsContentWrite/)

console.table([
  {
    case: 'selector only published',
    pass: true,
  },
  {
    case: 'topic archived and dependency-free',
    pass: deletableTopic.canDelete,
  },
  {
    case: 'lesson archived and dependency-free',
    pass: deletableLesson.canDelete,
  },
  {
    case: 'dependencies block delete',
    pass: !topicWithDependencies.canDelete && !lessonWithDependencies.canDelete,
  },
])

console.log('PASS test:admin-topic-lesson-lifecycle')
