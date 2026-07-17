export const PANDA_QUERY_SCHEMA_VERSION = 2

/**
 * Stable FNV-1a hash used by every Hanyu Panda runtime boundary.
 *
 * Keep this module free of browser, Firebase and Worker dependencies so the
 * frontend, draft service and Cloudflare Worker cannot drift independently.
 */
export function createPandaQueryHash(value = '') {
  const input = String(value || '')
  let hash = 0x811c9dc5

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }

  return `q${PANDA_QUERY_SCHEMA_VERSION}_${(hash >>> 0).toString(16).padStart(8, '0')}`
}

export function createPandaCanonicalHashSource(canonicalQuery = {}) {
  return [
    Number(canonicalQuery.schemaVersion || PANDA_QUERY_SCHEMA_VERSION),
    String(canonicalQuery.direction || ''),
    String(canonicalQuery.intent || ''),
    String(canonicalQuery.normalizedAccented || ''),
    String(canonicalQuery.normalizedNoTone || ''),
    String(canonicalQuery.phraseCandidate || ''),
    String(canonicalQuery.phraseCandidateNoTone || ''),
  ].join('|')
}

export function createPandaCanonicalQueryHash(canonicalQuery = {}) {
  return createPandaQueryHash(createPandaCanonicalHashSource(canonicalQuery))
}
