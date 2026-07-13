import { PANDA_INTENTS_CANONICAL } from './panda-contract.js'
import { normalizePandaText } from './knowledge/panda-knowledge-index.js'

const MAX_EXTERNAL_QUERY_LENGTH = 60
const HANZI_RE = /[\u4e00-\u9fff]/g
const BEGINNER_SCOPE_TOKENS = new Set([
  'sua', 'dau', 'nanh', 'dua', 'hau', 'do', 'den', 'tra', 'com', 'nuoc', 'banh', 'hoc', 'tieng', 'trung',
])

function hanziCount(value = '') {
  return String(value || '').match(HANZI_RE)?.length || 0
}

function isFullSentence(candidate = '') {
  const normalized = normalizePandaText(candidate)
  const tokens = normalized.split(/\s+/).filter(Boolean)
  if (hanziCount(candidate) >= 4) return true
  if (tokens.length >= 6) return true
  return /\b(toi|ban|minh|chung toi|thich|muon|uong|an|hoc|la|co|khong)\b/.test(normalized) && tokens.length >= 4
}

function isBeginnerChineseScope(candidate = '') {
  const normalized = normalizePandaText(candidate)
  if (!normalized) return false
  if (hanziCount(candidate) > 0) return true
  const tokens = normalized.split(/\s+/).filter(Boolean)
  if (!tokens.length) return false
  return tokens.length <= 4 || tokens.some((token) => BEGINNER_SCOPE_TOKENS.has(token))
}

export function isExternalVocabularyEligible({
  intent,
  candidate,
  officialHit = false,
  bundledHit = false,
  pendingDraftHit = false,
  scope = 'beginner_chinese',
} = {}) {
  const normalizedCandidate = normalizePandaText(candidate)
  const eligibleIntent = intent === PANDA_INTENTS_CANONICAL.VOCABULARY || intent === PANDA_INTENTS_CANONICAL.PHRASE

  if (!eligibleIntent) return { eligible: false, reason: 'intent_not_eligible' }
  if (!normalizedCandidate) return { eligible: false, reason: 'empty_candidate' }
  if (normalizedCandidate.length > MAX_EXTERNAL_QUERY_LENGTH) return { eligible: false, reason: 'candidate_too_long' }
  if (isFullSentence(candidate)) return { eligible: false, reason: 'full_sentence' }
  if (officialHit) return { eligible: false, reason: 'official_hit' }
  if (bundledHit) return { eligible: false, reason: 'bundled_hit' }
  if (pendingDraftHit) return { eligible: false, reason: 'pending_draft_hit' }
  if (scope !== 'beginner_chinese' || !isBeginnerChineseScope(candidate)) return { eligible: false, reason: 'out_of_beginner_scope' }

  return { eligible: true, reason: 'eligible' }
}

export const __test__ = {
  isFullSentence,
  isBeginnerChineseScope,
}
