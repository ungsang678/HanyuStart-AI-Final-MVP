// DISABLED in production_free_mode. No Firebase Functions, no Gemini API.
// Kept as a stub so that any remaining imports compile without error.

const CACHE_TTL = 24 * 60 * 60 * 1000
const MAX_SESSION_FALLBACKS = 5
const sessionCache = new Map()
let sessionFallbackCount = 0

async function sha256(message) {
  const msgUint8 = new TextEncoder().encode(message)
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function callGeminiTutor({ message, intent, entities, internalAnswerSummary, userLevel = 'beginner' }) {
  return { ok: false, disabled: true, reason: 'production_free_mode' }
}

export async function checkGeminiAvailability() {
  return { available: false, reason: 'production_free_mode' }
}

export function resetGeminiSession() {
  sessionCache.clear()
  sessionFallbackCount = 0
}
