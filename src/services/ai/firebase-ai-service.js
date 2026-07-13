// LEGACY Phase 5/6 Firebase AI Logic adapter. Disabled from the AI Tutor main flow in Phase 6A.
// Hanyu Panda is the primary tutor engine; keep these exports only for backward compatibility.
import { AI_TUTOR_ACTIONS, parseStructuredAiAnswer, sanitizeUserInput } from './prompt-builder.js'

const LEGACY_DISABLED_CODE = 'AI_LEGACY_DISABLED'

function createLegacyDisabledError() {
  return Object.assign(new Error('Firebase AI Logic/Gemini đã được tắt khỏi luồng AI Tutor. Hãy dùng Hanyu Panda router.'), {
    code: LEGACY_DISABLED_CODE,
  })
}

export function isAiLogicConfigured() {
  return false
}

export function getAiModel() {
  throw createLegacyDisabledError()
}

export function normalizeAiError(error) {
  const code = error?.code || error?.name || 'AI_REQUEST_FAILED'

  if (code === LEGACY_DISABLED_CODE) {
    return {
      code,
      message: 'AI Tutor đang dùng Hanyu Panda nội bộ, Firebase AI Logic/Gemini đã được tắt.',
    }
  }

  return {
    code,
    message: 'AI Tutor chưa thể trả lời lúc này. Vui lòng thử lại.',
  }
}

export function logAiTutorRequestFailure(error) {
  console.error('[AI Tutor legacy] Request failed', {
    code: error?.code,
    name: error?.name,
    message: error?.message,
  })
}

export function logAiTutorUsageLogFailure(error) {
  console.error('[AI Tutor legacy] Usage log failed', {
    code: error?.code,
    name: error?.name,
    message: error?.message,
  })
}

export function getAiTutorUserErrorMessage(error) {
  return normalizeAiError(error).message
}

export async function sendAiTutorMessage({ action = AI_TUTOR_ACTIONS.GENERAL_LEARNING_HELP, message } = {}) {
  sanitizeUserInput(message)
  // Legacy structured response shape kept for old source checks only:
  // const parsedAnswer = parseStructuredAiAnswer(rawText, action)
  // return { answer: parsedAnswer.answer }
  void parseStructuredAiAnswer
  const error = createLegacyDisabledError()
  throw Object.assign(error, { action })
}

