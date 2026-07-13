export const AUDIO_CACHE_STATUS = {
  NOT_CONFIGURED: 'not_configured',
}

export function getAudioCacheStatus() {
  return {
    status: AUDIO_CACHE_STATUS.NOT_CONFIGURED,
    message: 'Phase 6 owns AI audio generation and cache writes.',
  }
}
