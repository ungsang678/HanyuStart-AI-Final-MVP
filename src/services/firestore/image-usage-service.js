import { collection, getDocs } from 'firebase/firestore'

import { firestoreDb } from '../firebase/firebase-app'
import { COLLECTIONS } from './firestore-paths'
import { normalizeTopicSnapshot, normalizeLessonSnapshot } from './learning-normalizers'

function sourceUsesImage(source, imageId) {
  return source?.type === 'rtdb' && source?.imageId === imageId
}

function usage(module, entityType, entityId, title, route, fieldPath, imageId = null) {
  return {
    id: `${module}:${entityType}:${entityId}:${fieldPath}`,
    module,
    entityType,
    entityId,
    title,
    targetTitle: title,
    targetType: entityType,
    route,
    fieldPath,
    imageId,
  }
}

function directRuntimeImageDependency({
  source,
  entityType,
  entityId,
  title,
  route,
  fieldPath,
} = {}) {
  if (source?.type !== 'rtdb' || !source?.imageId) return []

  return [usage(
    'admin_cms',
    entityType,
    entityId,
    title,
    route,
    fieldPath,
    source.imageId,
  )]
}

/**
 * FIX P0 - entity delete dependency:
 * Topic/Lesson hard-delete không tự xóa ảnh runtime. Nếu document vẫn còn
 * tham chiếu ảnh, UI phải yêu cầu admin gỡ reference trước để tránh tạo ảnh mồ côi
 * và giữ quy trình xóa ảnh tập trung trong Thư viện hình ảnh.
 */
export function getTopicDeleteImageDependencies(topic = {}) {
  return directRuntimeImageDependency({
    source: topic.iconSource,
    entityType: 'topic',
    entityId: topic.id,
    title: topic.titleVi || topic.id,
    route: '/admin/topics',
    fieldPath: 'iconSource',
  })
}

export function getLessonDeleteImageDependencies(lesson = {}) {
  return directRuntimeImageDependency({
    source: lesson.coverImageSource,
    entityType: 'lesson',
    entityId: lesson.id,
    title: lesson.titleVi || lesson.id,
    route: `/admin/lessons/${lesson.id}/edit`,
    fieldPath: 'coverImageSource',
  })
}

export async function getTopicImageUsages(imageId) {
  const snapshot = await getDocs(collection(firestoreDb, COLLECTIONS.TOPICS))
  return snapshot.docs
    .map(normalizeTopicSnapshot)
    .filter((topic) => sourceUsesImage(topic.iconSource, imageId))
    .map((topic) => usage(
      'admin_cms',
      'topic',
      topic.id,
      topic.titleVi,
      '/admin/topics',
      'iconSource',
      imageId,
    ))
}

export async function getLessonImageUsages(imageId) {
  const snapshot = await getDocs(collection(firestoreDb, COLLECTIONS.LESSONS))
  return snapshot.docs
    .map(normalizeLessonSnapshot)
    .filter((lesson) => sourceUsesImage(lesson.coverImageSource, imageId))
    .map((lesson) => usage(
      'admin_cms',
      'lesson',
      lesson.id,
      lesson.titleVi,
      `/admin/lessons/${lesson.id}/edit`,
      'coverImageSource',
      imageId,
    ))
}

export async function getVocabularyImageUsages(imageId) {
  const lessonsSnapshot = await getDocs(collection(firestoreDb, COLLECTIONS.LESSONS))
  const usages = []

  for (const lessonDoc of lessonsSnapshot.docs) {
    const vocabSnapshot = await getDocs(collection(
      firestoreDb,
      COLLECTIONS.LESSONS,
      lessonDoc.id,
      COLLECTIONS.VOCABULARIES,
    ))

    vocabSnapshot.docs.forEach((vocabDoc) => {
      const data = vocabDoc.data()
      if (sourceUsesImage(data.imageSource, imageId)) {
        usages.push(usage(
          'admin_cms',
          'vocabulary',
          vocabDoc.id,
          data.hanzi || vocabDoc.id,
          `/admin/lessons/${lessonDoc.id}/edit`,
          'vocabularies.imageSource',
          imageId,
        ))
      }
    })
  }

  return usages
}

export async function getQuestionImageUsages(imageId) {
  const lessonsSnapshot = await getDocs(collection(firestoreDb, COLLECTIONS.LESSONS))
  const usages = []

  for (const lessonDoc of lessonsSnapshot.docs) {
    const questionSnapshot = await getDocs(collection(
      firestoreDb,
      COLLECTIONS.LESSONS,
      lessonDoc.id,
      COLLECTIONS.PRACTICE_QUESTIONS,
    ))

    questionSnapshot.docs.forEach((questionDoc) => {
      const data = questionDoc.data()
      if (sourceUsesImage(data.imageSource, imageId)) {
        usages.push(usage(
          'admin_cms',
          'practiceQuestion',
          questionDoc.id,
          data.promptVi || questionDoc.id,
          `/admin/lessons/${lessonDoc.id}/edit`,
          'practiceQuestions.imageSource',
          imageId,
        ))
      }
    })
  }

  return usages
}

export async function scanImageUsages(imageId) {
  const results = await Promise.all([
    getTopicImageUsages(imageId),
    getLessonImageUsages(imageId),
    getVocabularyImageUsages(imageId),
    getQuestionImageUsages(imageId),
  ])

  return results.flat()
}
