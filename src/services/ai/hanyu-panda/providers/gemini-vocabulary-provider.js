export async function callGeminiVocabularyLookup() {
  return {
    ok: false,
    error: 'provider_disabled_phase2a_cloudflare_only',
    provider: 'cloudflare_workers_ai',
    model: null,
    externalAiUsed: false,
  }
}
