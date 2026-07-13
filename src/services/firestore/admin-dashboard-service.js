import {
  collection,
  collectionGroup,
  getCountFromServer,
  getDocs,
  limit as limitQuery,
  query,
  where,
} from 'firebase/firestore'

import {
  formatAdminDateTimeMeta,
  getAiActionLabel,
  getAiActivityTitle,
  getDashboardSourceLabel,
} from '../../constants/admin-labels'
import { LEARNING_STATUSES } from '../../constants/learning'
import { getAdminAiUsageSummary } from '../ai/ai-usage-service'
import { firestoreDb } from '../firebase/firebase-app'
import { listRuntimeImages } from '../rtdb/image-library-service'
import { COLLECTIONS } from './firestore-paths'

const DEFAULT_CHARTS = {
  lessonStatusStats: [
    { label: 'Đã xuất bản', value: 0 },
    { label: 'Bản nháp', value: 0 },
    { label: 'Đã lưu trữ', value: 0 },
  ],
  completionStats: [
    { label: '0-24%', value: 0 },
    { label: '25-74%', value: 0 },
    { label: '75-100%', value: 0 },
  ],
  quizScoreStats: [
    { label: 'Dưới 50%', value: 0 },
    { label: '50-79%', value: 0 },
    { label: '80-100%', value: 0 },
  ],
}

const EMPTY_AI_USAGE_SUMMARY = {
  totalToday: 0,
  failedToday: 0,
  activeUsersToday: 0,
  byAction: [],
  logs: [],
}

const DAY_IN_MS = 24 * 60 * 60 * 1000

export function normalizeDashboardError(error, source = '') {
  const rawText = `${error?.code || ''} ${error?.message || ''}`.trim()
  const sourceLabel = getDashboardSourceLabel(source)

  if (/permission-denied|Missing or insufficient permissions/i.test(rawText)) {
    return {
      status: 'permissionDenied',
      message: `${sourceLabel}: Không tải được do thiếu quyền đọc dữ liệu.`,
      technicalMessage: error?.message || rawText,
    }
  }

  if (/index|requires an index|failed-precondition/i.test(rawText)) {
    return {
      status: 'indexRequired',
      message: `${sourceLabel}: Cần tạo hoặc deploy Firestore index.`,
      technicalMessage: error?.message || rawText,
    }
  }

  if (/PERMISSION_DENIED|permission_denied|RTDB|Realtime Database/i.test(rawText)) {
    return {
      status: 'permissionDenied',
      message: `${sourceLabel}: Không tải được dữ liệu RTDB. Hãy đăng xuất rồi đăng nhập lại tài khoản quản trị.`,
      technicalMessage: error?.message || rawText,
    }
  }

  return {
    status: 'error',
    message: `${sourceLabel}: Không tải được dữ liệu. Vui lòng thử lại.`,
    technicalMessage: error?.message || rawText,
  }
}

async function safeRead(key, reader, fallback) {
  try {
    return {
      key,
      ok: true,
      status: 'success',
      value: await reader(),
      error: '',
      technicalError: '',
    }
  } catch (error) {
    const normalized = normalizeDashboardError(error, key)

    return {
      key,
      ok: false,
      status: normalized.status,
      value: fallback,
      error: normalized.message,
      technicalError: normalized.technicalMessage,
    }
  }
}

async function getServerCount(targetQuery) {
  const snapshot = await getCountFromServer(targetQuery)
  return Number(snapshot.data().count || 0)
}

function cloneChartItems(items) {
  return items.map((item) => ({ ...item }))
}

function toNumber(value) {
  const numberValue = Number(value || 0)
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : 0
}

function toDate(value) {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value?.toDate === 'function') {
    const date = value.toDate()
    return Number.isNaN(date?.getTime?.()) ? null : date
  }

  if (typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  if (typeof value === 'string') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  if (typeof value === 'object' && typeof value.seconds === 'number') {
    const date = new Date(value.seconds * 1000)
    return Number.isNaN(date.getTime()) ? null : date
  }

  return null
}

function makeDateKey(date) {
  if (!date) return ''

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatTrendLabel(date) {
  if (!date) return ''

  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')

  return `${day}/${month}`
}

function getLast7DayTrendTemplate() {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getTime() - (6 - index) * DAY_IN_MS)

    return {
      key: makeDateKey(date),
      label: formatTrendLabel(date),
      ai: 0,
      quiz: 0,
      progress: 0,
    }
  })
}

function incrementTrendValue(pointsByKey, value, field) {
  const date = toDate(value)
  if (!date) return

  date.setHours(0, 0, 0, 0)

  const key = makeDateKey(date)
  const point = pointsByKey.get(key)

  if (point) {
    point[field] += 1
  }
}

function formatPercent(part, total) {
  if (!total || total <= 0) return '0%'
  return `${Math.round((part / total) * 100)}%`
}

function bucketProgress(progressRows) {
  return progressRows.reduce((result, item) => {
    const percent = Number(item.progressPercent || 0)

    if (percent >= 75) {
      result[2].value += 1
    } else if (percent >= 25) {
      result[1].value += 1
    } else {
      result[0].value += 1
    }

    return result
  }, cloneChartItems(DEFAULT_CHARTS.completionStats))
}

function bucketQuizAttemptScores(attemptRows) {
  return attemptRows.reduce((result, item) => {
    const score = Number(item.score || 0)

    if (score >= 80) {
      result[2].value += 1
    } else if (score >= 50) {
      result[1].value += 1
    } else {
      result[0].value += 1
    }

    return result
  }, cloneChartItems(DEFAULT_CHARTS.quizScoreStats))
}

function normalizeAiUsageSummary(aiSummary = EMPTY_AI_USAGE_SUMMARY) {
  return {
    ...EMPTY_AI_USAGE_SUMMARY,
    ...aiSummary,
    byAction: (aiSummary.byAction || []).map((item) => ({
      ...item,
      label: getAiActionLabel(item.action),
      value: Number(item.count || item.value || 0),
      count: Number(item.count || item.value || 0),
    })),
    logs: aiSummary.logs || [],
  }
}

function createRecentActivities(aiSummary, images) {
  const aiActivities = (aiSummary.logs || []).slice(0, 5).map((log) => ({
    id: `ai-${log.id}`,
    title: getAiActivityTitle(log.action, log.status, log.source),
    meta: `${log.userName || log.userEmail || log.uid || 'Người dùng'} · ${formatAdminDateTimeMeta(log.createdAt)}`,
    type: 'ai',
    status: log.status || 'success',
  }))

  const imageActivities = images.slice(0, Math.max(5 - aiActivities.length, 0)).map((image) => ({
    id: `image-${image.imageId}`,
    title: 'Ảnh runtime được cập nhật',
    meta: `${image.title || 'Ảnh runtime'} · ${image.status || 'active'}`,
    type: 'image',
    status: image.status || 'active',
  }))

  return [...aiActivities, ...imageActivities]
}

function createErrorList(results) {
  return results
    .filter((result) => !result.ok)
    .map((result) => ({
      source: result.key,
      sourceLabel: getDashboardSourceLabel(result.key),
      status: result.status,
      message: result.error,
      technicalMessage: result.technicalError,
    }))
}

function createSystemHealth(errors) {
  if (errors.length > 0) {
    return {
      status: 'warning',
      label: 'Cần kiểm tra',
      message: `${errors.length} nguồn dữ liệu cần được kiểm tra quyền hoặc index.`,
    }
  }

  return {
    status: 'healthy',
    label: 'Ổn định',
    message: 'Tất cả nguồn dữ liệu chính đang hoạt động.',
  }
}

function createActivityTrend7Days(aiSummary, quizAttemptRows, progressRows) {
  const points = getLast7DayTrendTemplate()
  const pointsByKey = new Map(points.map((point) => [point.key, point]))

  ;(aiSummary.logs || []).forEach((log) => {
    incrementTrendValue(pointsByKey, log.createdAt, 'ai')
  })

  ;(quizAttemptRows || []).forEach((attempt) => {
    incrementTrendValue(
      pointsByKey,
      attempt.completedAt || attempt.createdAt,
      'quiz',
    )
  })

  ;(progressRows || []).forEach((progress) => {
    incrementTrendValue(
      pointsByKey,
      progress.updatedAt ||
        progress.lastStudiedAt ||
        progress.lastQuizCompletedAt ||
        progress.lastPracticedAt,
      'progress',
    )
  })

  return points
}

function createInsights({
  publishedLessons,
  draftLessons,
  archivedLessons,
  progressRows,
  quizAttemptRows,
  aiUsageStats,
  errors,
}) {
  const totalLessons = publishedLessons + draftLessons + archivedLessons
  const highCompletionCount = progressRows.filter((item) => Number(item.progressPercent || 0) >= 75).length
  const goodQuizCount = quizAttemptRows.filter((item) => Number(item.score || 0) >= 80).length
  const totalAiToday = toNumber(aiUsageStats.totalToday)
  const failedAiToday = toNumber(aiUsageStats.failedToday)
  const successfulAiToday = Math.max(totalAiToday - failedAiToday, 0)

  return [
    {
      key: 'publishRate',
      label: 'Tỷ lệ xuất bản',
      value: formatPercent(publishedLessons, totalLessons),
      detail: `${publishedLessons}/${totalLessons || 0} bài học đang hiển thị`,
      status: totalLessons > 0 ? 'success' : 'empty',
    },
    {
      key: 'highCompletionRate',
      label: 'Hoàn thành cao',
      value: formatPercent(highCompletionCount, progressRows.length),
      detail: `${highCompletionCount}/${progressRows.length || 0} tiến độ đạt từ 75%`,
      status: progressRows.length > 0 ? 'success' : 'empty',
    },
    {
      key: 'goodQuizRate',
      label: 'Quiz tốt',
      value: formatPercent(goodQuizCount, quizAttemptRows.length),
      detail: `${goodQuizCount}/${quizAttemptRows.length || 0} lượt quiz đạt từ 80%`,
      status: quizAttemptRows.length > 0 ? 'success' : 'empty',
    },
    {
      key: 'aiSuccessRate',
      label: 'Hanyu Panda thành công',
      value: formatPercent(successfulAiToday, totalAiToday),
      detail: `${successfulAiToday}/${totalAiToday || 0} yêu cầu Hanyu Panda thành công hôm nay`,
      status: totalAiToday > 0 ? 'success' : 'empty',
    },
    {
      key: 'dataHealth',
      label: 'Sức khỏe dữ liệu',
      value: errors.length > 0 ? 'Cần kiểm tra' : 'Ổn định',
      detail: errors.length > 0
        ? `${errors.length} nguồn dữ liệu đang có cảnh báo`
        : 'Không có cảnh báo dữ liệu',
      status: errors.length > 0 ? 'warning' : 'success',
    },
  ]
}

export async function getAdminDashboardSummary() {
  const lessonsRef = collection(firestoreDb, COLLECTIONS.LESSONS)
  const statusQueries = [
    query(lessonsRef, where('status', '==', LEARNING_STATUSES.PUBLISHED)),
    query(lessonsRef, where('status', '==', LEARNING_STATUSES.DRAFT)),
    query(lessonsRef, where('status', '==', LEARNING_STATUSES.ARCHIVED)),
  ]

  const results = await Promise.all([
    safeRead('users', () => getServerCount(collection(firestoreDb, COLLECTIONS.USERS)), 0),

    safeRead('topics', () => getServerCount(collection(firestoreDb, COLLECTIONS.TOPICS)), 0),

    safeRead(
      'lessonStatuses',
      async () => Promise.all(statusQueries.map(getServerCount)),
      [0, 0, 0],
    ),

    safeRead(
      'quizAttempts',
      () => getServerCount(collectionGroup(firestoreDb, COLLECTIONS.QUIZ_ATTEMPTS)),
      0,
    ),

    safeRead('progress', async () => {
      const snapshot = await getDocs(query(
        collectionGroup(firestoreDb, COLLECTIONS.PROGRESS),
        limitQuery(500),
      ))

      return snapshot.docs.map((docSnap) => docSnap.data() || {})
    }, []),

    safeRead('quizAttemptRows', async () => {
      const snapshot = await getDocs(query(
        collectionGroup(firestoreDb, COLLECTIONS.QUIZ_ATTEMPTS),
        limitQuery(500),
      ))

      return snapshot.docs.map((docSnap) => docSnap.data() || {})
    }, []),

    safeRead('aiUsage', () => getAdminAiUsageSummary({ limitCount: 60 }), EMPTY_AI_USAGE_SUMMARY),

    safeRead('runtimeImages', () => listRuntimeImages({ status: 'all' }), []),
  ])

  const byKey = Object.fromEntries(results.map((result) => [result.key, result]))

  const [publishedLessons, draftLessons, archivedLessons] = byKey.lessonStatuses.value
  const progressRows = Array.isArray(byKey.progress.value) ? byKey.progress.value : []
  const quizAttemptRows = Array.isArray(byKey.quizAttemptRows.value) ? byKey.quizAttemptRows.value : []
  const aiUsageStats = normalizeAiUsageSummary(byKey.aiUsage.value)
  const images = Array.isArray(byKey.runtimeImages.value) ? byKey.runtimeImages.value : []
  const errors = createErrorList(results)
  const lessonStatusStats = [
    { label: 'Đã xuất bản', value: publishedLessons },
    { label: 'Bản nháp', value: draftLessons },
    { label: 'Đã lưu trữ', value: archivedLessons },
  ]
  const completionStats = byKey.progress.ok
    ? bucketProgress(progressRows)
    : cloneChartItems(DEFAULT_CHARTS.completionStats)
  const quizScoreStats = byKey.quizAttemptRows.ok
    ? bucketQuizAttemptScores(quizAttemptRows)
    : cloneChartItems(DEFAULT_CHARTS.quizScoreStats)
  const systemHealth = createSystemHealth(errors)
  const activityTrend7Days = createActivityTrend7Days(aiUsageStats, quizAttemptRows, progressRows)
  const insights = createInsights({
    publishedLessons,
    draftLessons,
    archivedLessons,
    progressRows,
    quizAttemptRows,
    aiUsageStats,
    errors,
  })

  return {
    systemHealth,

    kpis: [
      {
        key: 'users',
        label: 'Người dùng',
        value: byKey.users.value,
        status: byKey.users.status,
        detail: 'Tổng hồ sơ người dùng',
      },
      {
        key: 'topics',
        label: 'Chủ đề',
        value: byKey.topics.value,
        status: byKey.topics.status,
        detail: 'Tổng chủ đề học',
      },
      {
        key: 'publishedLessons',
        label: 'Bài học đã xuất bản',
        value: publishedLessons,
        status: byKey.lessonStatuses.status,
        detail: 'Bài học đang hiển thị cho học viên',
      },
      {
        key: 'draftLessons',
        label: 'Bài học nháp',
        value: draftLessons,
        status: byKey.lessonStatuses.status,
        detail: 'Cần duyệt hoặc hoàn thiện',
      },
      {
        key: 'quizAttempts',
        label: 'Lượt làm quiz',
        value: byKey.quizAttempts.value,
        status: byKey.quizAttempts.status,
        detail: 'Tổng lượt làm quiz',
      },
      {
        key: 'aiToday',
        label: 'Yêu cầu Hanyu Panda hôm nay',
        value: aiUsageStats.totalToday,
        status: byKey.aiUsage.status,
        detail: 'Tổng yêu cầu học tập qua Hanyu Panda hôm nay',
      },
      {
        key: 'runtimeImages',
        label: 'Ảnh runtime',
        value: images.length,
        status: byKey.runtimeImages.status,
        detail: 'Tổng ảnh trong RTDB runtimeImages',
      },
    ],

    insights,

    lessonStatusStats,
    completionStats,
    quizScoreStats,
    aiUsageStats,
    activityTrend7Days,
    recentActivities: createRecentActivities(aiUsageStats, images),
    errors,
  }
}