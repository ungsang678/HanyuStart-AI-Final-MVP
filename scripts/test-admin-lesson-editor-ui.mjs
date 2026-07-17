import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const files = {
  editor: new URL('../src/views/admin/LessonEditorView.vue', import.meta.url),
  header: new URL('../src/components/admin/lesson-editor/LessonEditorHeader.vue', import.meta.url),
  preview: new URL('../src/views/admin/LessonPreviewView.vue', import.meta.url),
  drawer: new URL('../src/components/admin/lesson-editor/LessonQuestionDrawer.vue', import.meta.url),
  list: new URL('../src/components/admin/lesson-editor/LessonQuestionList.vue', import.meta.url),
  service: new URL('../src/services/firestore/admin-question-service.js', import.meta.url),
  lessonService: new URL('../src/services/firestore/admin-lesson-service.js', import.meta.url),
  store: new URL('../src/stores/admin-cms.store.js', import.meta.url),
  constants: new URL('../src/constants/learning.js', import.meta.url),
}

const source = Object.fromEntries(await Promise.all(
  Object.entries(files).map(async ([key, url]) => [key, await readFile(url, 'utf8')]),
))

assert.match(source.editor, /Chỉnh sửa bài học:/)
assert.match(source.editor, /Thông tin cơ bản/)
assert.match(source.editor, /Câu hỏi luyện tập/)
assert.match(source.editor, /LessonQuestionDrawer/)
assert.match(source.editor, /LessonQuestionList/)
assert.doesNotMatch(source.editor, />Save Basic Info</)
assert.doesNotMatch(source.editor, />Add item</)
assert.doesNotMatch(source.editor, />Practice\/Quiz Questions</)

assert.match(source.drawer, /Sử dụng câu hỏi cho/)
assert.match(source.drawer, /Chọn đáp án đúng bằng nút tròn/)
assert.match(source.drawer, /Hình ảnh và thiết lập nâng cao/)
assert.match(source.drawer, /lesson-question-drawer__footer/)
assert.match(source.drawer, /QUESTION_TYPES\.SENTENCE_ORDER/)
assert.match(source.drawer, /speechSynthesis/)

assert.match(source.list, /Tìm theo nội dung, chữ Hán hoặc đáp án/)
assert.match(source.list, /Nhân bản/)
assert.match(source.list, /Đáp án:/)
assert.match(source.list, /Cần kiểm tra/)

assert.match(source.service, /Các lựa chọn không được trùng nhau/)
assert.match(source.service, /resolveCreateSortOrder/)
assert.match(source.service, /sameNormalizedMultiset/)
assert.match(source.service, /fallbackToPractice: false/)

assert.match(source.lessonService, /hasDuplicateQuestionOptions/)
assert.match(source.lessonService, /questionOptionsContainAnswer/)
assert.match(source.lessonService, /sameQuestionTokenMultiset/)

assert.match(source.store, /isSavingContent/)
assert.match(source.store, /contentError/)
assert.match(source.store, /pendingContentKey/)
assert.match(source.store, /beginContentMutation/)

assert.match(source.constants, /QUESTION_TYPE_LABELS/)
assert.match(source.constants, /QUESTION_SKILL_TYPE_LABELS/)
assert.match(source.constants, /QUESTION_USAGE_LABELS/)

assert.match(source.preview, /Kiểm tra điều kiện xuất bản/)
assert.match(source.preview, /Câu hỏi luyện tập/)
assert.doesNotMatch(source.preview, /Preview lesson/)

console.log('PASS test:admin-lesson-editor-ui')
