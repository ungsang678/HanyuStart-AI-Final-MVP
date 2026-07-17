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
import {
  createDashboardActivityTrend7Days,
  createTodayPandaUsageSummary,
} from '../ai/hanyu-panda/panda-dashboard-trend'
import { getHanyuPandaSevenDaySummary } from '../ai/ai-usage-service'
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
  attemptedToday: 0,
  successfulToday: 0,
  rejectedToday: 0,
  failedToday: 0,
  activeUsersToday: 0,
  byAction: [],
  logs: [],
  recentActivity: [],
  productMetrics: {
    requests: 0,
    attempted: 0,
    successful: 0,
    rejected: 0,
    failed: 0,
    trusted: 0,
    validAiOutputs: 0,
    hardRejected: 0,
    timeout: 0,
    rateLimited: 0,
  },
}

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
  const attemptedToday = Number(
    aiSummary.attemptedToday
    ?? aiSummary.productMetrics?.attempted
    ?? aiSummary.productMetrics?.requests
    ?? 0,
  )
  const successfulToday = Number(
    aiSummary.successfulToday
    ?? aiSummary.productMetrics?.successful
    ?? aiSummary.totalToday
    ?? 0,
  )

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
    recentActivity: aiSummary.recentActivity || [],
    attemptedToday,
    successfulToday,
    // Backward-compatible field used by existing KPI components. It now means
    // total Panda requests today, matching the monitoring page definition.
    totalToday: attemptedToday,
  }
}

function createRecentActivities(aiSummary, images) {
  const canonicalActivity = Array.isArray(aiSummary.recentActivity)
    && aiSummary.recentActivity.length
    ? aiSummary.recentActivity
    : (aiSummary.logs || [])
  const aiActivities = canonicalActivity.slice(0, 5).map((log) => ({
    id: `ai-${log.id || log.requestId}`,
    title: log.label || getAiActivityTitle(log.action, log.status, log.source),
    meta: `${log.user || log.userName || log.userEmail || log.uid || 'Người dùng'} · ${formatAdminDateTimeMeta(log.createdAt)}`,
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
  const attemptedAiToday = toNumber(
    aiUsageStats.productMetrics?.attempted
    ?? aiUsageStats.productMetrics?.requests
    ?? aiUsageStats.attemptedToday,
  )
  const successfulAiToday = toNumber(
    aiUsageStats.productMetrics?.successful
    ?? aiUsageStats.successfulToday
    ?? aiUsageStats.totalToday,
  )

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
      value: formatPercent(successfulAiToday, attemptedAiToday),
      detail: `${successfulAiToday}/${attemptedAiToday || 0} yêu cầu Hanyu Panda thành công hôm nay`,
      status: attemptedAiToday > 0 ? 'success' : 'empty',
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

    safeRead(
      'aiUsage',
      () => getHanyuPandaSevenDaySummary({ limitCount: 1000 }),
      EMPTY_AI_USAGE_SUMMARY,
    ),

    safeRead('runtimeImages', () => listRuntimeImages({ status: 'all' }), []),
  ])

  const byKey = Object.fromEntries(results.map((result) => [result.key, result]))

  const [publishedLessons, draftLessons, archivedLessons] = byKey.lessonStatuses.value
  const progressRows = Array.isArray(byKey.progress.value) ? byKey.progress.value : []
  const quizAttemptRows = Array.isArray(byKey.quizAttemptRows.value) ? byKey.quizAttemptRows.value : []
  const aiUsage7Days = normalizeAiUsageSummary(byKey.aiUsage.value)
  const aiUsageStats = normalizeAiUsageSummary(
    createTodayPandaUsageSummary(aiUsage7Days),
  )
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
  const activityTrend7Days = createDashboardActivityTrend7Days({
    pandaLogs: aiUsage7Days.logs,
    quizAttempts: quizAttemptRows,
    progressRows,
  })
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
        detail: 'Tổng yêu cầu Hanyu Panda trong ngày',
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
    aiUsage7Days,
    activityTrend7Days,
    recentActivities: createRecentActivities(aiUsage7Days, images),
    errors,
  }
}
