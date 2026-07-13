const DEFAULT_LANGUAGE = 'zh-CN'
const DEFAULT_VOICE_TIMEOUT_MS = 1800

const CHINESE_VOICE_LANG_PRIORITY = [
  'zh-CN',
  'zh-Hans',
  'zh-SG',
  'zh-TW',
  'zh-HK',
  'zh',
]

const HANZI_PATTERN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/u
const HANZI_AND_CHINESE_PUNCTUATION_PATTERN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF，。！？、：；]+/gu

export const PRONUNCIATION_PROVIDER_TYPES = {
  BROWSER_TTS: 'browser_tts',
  AI_TTS: 'ai_tts',
  STATIC_AUDIO: 'static_audio',
}

let activeSpeech = null
let cachedVoicesPromise = null
let lastSelectedVoice = null
let pronunciationDebugEnabled = false

function getSpeechSynthesis() {
  if (typeof window === 'undefined') return null
  return window.speechSynthesis || null
}

function getUtteranceConstructor() {
  if (typeof window === 'undefined') return null
  return window.SpeechSynthesisUtterance || null
}

function isDebugEnabled() {
  return pronunciationDebugEnabled || import.meta.env?.DEV === true
}

function debugLog(eventName, details = {}) {
  if (!isDebugEnabled()) return
  console.debug('[pronunciation]', eventName, details)
}

function hasChineseText(value) {
  return HANZI_PATTERN.test(String(value || ''))
}

function serializeVoice(voice) {
  if (!voice) return null

  return {
    name: voice.name,
    lang: voice.lang,
    localService: Boolean(voice.localService),
  }
}

function emitStatus(options, status, details = {}) {
  debugLog(status, details)
  options?.onStatus?.({
    status,
    ...details,
  })
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function clearActiveSpeech(speech) {
  if (activeSpeech === speech) activeSpeech = null
}

function settleSpeech(speech, outcome, payload) {
  if (!speech || speech.settled) return

  speech.settled = true
  clearActiveSpeech(speech)

  if (outcome === 'resolve') {
    speech.resolve(payload)
    return
  }

  speech.reject(payload)
}

function cancelActiveSpeech(synth, reason = 'cancelled') {
  if (activeSpeech && !activeSpeech.settled) {
    const error = createPronunciationError('CANCELLED', 'Phát âm mẫu đã bị dừng.', { reason })
    emitStatus(activeSpeech.options, 'cancelled', {
      code: error.code,
      message: error.message,
      reason,
    })
    settleSpeech(activeSpeech, 'reject', error)
  }

  synth?.cancel?.()
}

export function setPronunciationDebug(enabled) {
  pronunciationDebugEnabled = Boolean(enabled)
}

export function getLastSelectedVoice() {
  return serializeVoice(lastSelectedVoice)
}

export function createPronunciationError(code, message, details = {}) {
  const error = new Error(message)
  error.name = 'PronunciationError'
  error.code = code
  error.details = details
  return error
}

export function isSpeechSynthesisSupported() {
  return Boolean(getSpeechSynthesis() && getUtteranceConstructor())
}

export function getAvailableVoices() {
  const synth = getSpeechSynthesis()
  return synth?.getVoices?.() || []
}

export function loadVoices(options = {}) {
  const synth = getSpeechSynthesis()
  if (!synth) return Promise.resolve([])

  const currentVoices = synth.getVoices?.() || []
  if (currentVoices.length > 0) return Promise.resolve(currentVoices)
  if (cachedVoicesPromise) return cachedVoicesPromise

  const timeoutMs = options.timeoutMs || DEFAULT_VOICE_TIMEOUT_MS
  cachedVoicesPromise = new Promise((resolve) => {
    let settled = false
    const previousVoicesChangedHandler = synth.onvoiceschanged

    const finish = () => {
      if (settled) return
      settled = true
      synth.removeEventListener?.('voiceschanged', finish)
      if (synth.onvoiceschanged === finish) synth.onvoiceschanged = previousVoicesChangedHandler
      const voices = synth.getVoices?.() || []
      if (voices.length === 0) cachedVoicesPromise = null
      debugLog('voices_loaded', { count: voices.length })
      resolve(voices)
    }

    synth.addEventListener?.('voiceschanged', finish, { once: true })
    synth.onvoiceschanged = finish
    window.setTimeout(finish, timeoutMs)
  })

  return cachedVoicesPromise
}

export function findChineseVoice(voices = []) {
  const normalizedVoices = voices.filter((voice) => Boolean(voice?.lang))

  for (const targetLang of CHINESE_VOICE_LANG_PRIORITY) {
    const target = targetLang.toLowerCase()
    const candidates = normalizedVoices.filter((voice) => {
      const voiceLang = voice.lang.toLowerCase()
      return voiceLang === target || voiceLang.startsWith(`${target}-`)
    })

    const localVoice = candidates.find((voice) => voice.localService)
    if (localVoice) return localVoice
    if (candidates.length > 0) return candidates[0]
  }

  return null
}

export async function getChineseVoiceStatus(options = {}) {
  const supported = isSpeechSynthesisSupported()
  const voices = supported ? await loadVoices(options) : []
  const selectedVoice = findChineseVoice(voices)
  const availableChineseVoices = voices
    .filter((voice) => CHINESE_VOICE_LANG_PRIORITY.some((targetLang) => {
      const voiceLang = voice.lang?.toLowerCase() || ''
      const target = targetLang.toLowerCase()
      return voiceLang === target || voiceLang.startsWith(`${target}-`)
    }))
    .map(serializeVoice)

  return {
    supported,
    voicesLoaded: voices.length > 0,
    hasChineseVoice: Boolean(selectedVoice),
    selectedVoice: serializeVoice(selectedVoice),
    availableChineseVoices,
  }
}

export function normalizeChineseSpeakText(text, options = {}) {
  const originalText = String(text ?? '').trim()
  if (!originalText) return ''

  const withoutPronunciationHints = originalText
    .replace(/\[[^\]]*\]/g, (segment) => (hasChineseText(segment) ? segment : ' '))
    .replace(/（[^）]*）|\([^)]*\)/g, (segment) => (hasChineseText(segment) ? segment : ' '))
    .replace(/[·|/\\]+/g, ' ')
  const chineseParts = withoutPronunciationHints.match(HANZI_AND_CHINESE_PUNCTUATION_PATTERN) || []
  const normalizedText = chineseParts.join('').replace(/\s+/g, ' ').trim()

  if (normalizedText) return normalizedText
  return options.nonChineseFallback ? originalText : ''
}

export function stopSpeaking() {
  const synth = getSpeechSynthesis()
  cancelActiveSpeech(synth, 'manual_stop')
}

export async function speakChinese(text, options = {}) {
  const {
    lang = DEFAULT_LANGUAGE,
    rate = 0.85,
    pitch = 1,
    volume = 1,
    allowFallbackVoice = false,
    debugLabel = '',
  } = options

  if (!isSpeechSynthesisSupported()) {
    const error = createPronunciationError(
      'UNSUPPORTED',
      'Trình duyệt hiện không hỗ trợ phát âm mẫu.',
      { debugLabel },
    )
    emitStatus(options, 'error', { code: error.code, message: error.message, debugLabel })
    throw error
  }

  const normalizedText = normalizeChineseSpeakText(text)

  debugLog('normalize', {
    debugLabel,
    originalText: text,
    normalizedText,
  })

  if (!normalizedText) {
    const error = createPronunciationError(
      'NO_SPEAKABLE_TEXT',
      'Câu này chưa có nội dung tiếng Trung để phát âm.',
      { debugLabel, originalText: text },
    )
    emitStatus(options, 'error', { code: error.code, message: error.message, debugLabel })
    throw error
  }

  const synth = getSpeechSynthesis()
  const SpeechSynthesisUtterance = getUtteranceConstructor()

  emitStatus(options, 'loading_voices', { text: normalizedText, debugLabel })
  const voices = await loadVoices(options)
  const selectedVoice = findChineseVoice(voices)

  if (!selectedVoice && !allowFallbackVoice) {
    const error = createPronunciationError(
      'NO_CHINESE_VOICE',
      'Thiết bị chưa có giọng đọc tiếng Trung.',
      { debugLabel, availableVoiceCount: voices.length },
    )
    emitStatus(options, 'no_voice', { code: error.code, message: error.message, text: normalizedText, debugLabel })
    throw error
  }

  if (synth.speaking || synth.pending || activeSpeech) {
    cancelActiveSpeech(synth, 'new_speech')
    await wait(50)
  }

  const utterance = new SpeechSynthesisUtterance(normalizedText)
  utterance.lang = selectedVoice?.lang || lang
  utterance.voice = selectedVoice || null
  utterance.rate = rate
  utterance.pitch = pitch
  utterance.volume = volume
  lastSelectedVoice = selectedVoice || null

  return new Promise((resolve, reject) => {
    const speech = {
      utterance,
      options,
      reject,
      resolve,
      settled: false,
    }

    activeSpeech = speech

    utterance.onstart = () => {
      emitStatus(options, 'speaking', {
        text: normalizedText,
        voice: serializeVoice(selectedVoice),
        debugLabel,
      })
    }

    utterance.onend = () => {
      emitStatus(options, 'ended', {
        text: normalizedText,
        voice: serializeVoice(selectedVoice),
        debugLabel,
      })
      settleSpeech(speech, 'resolve', {
        text: normalizedText,
        voice: serializeVoice(selectedVoice),
      })
    }

    utterance.onerror = (event) => {
      if (speech.settled) return

      const isCancelled = event.error === 'interrupted' || event.error === 'canceled'
      const error = isCancelled
        ? createPronunciationError('CANCELLED', 'Phát âm mẫu đã bị dừng.', { eventError: event.error, debugLabel })
        : createPronunciationError('SPEECH_ERROR', 'Không thể phát âm lúc này.', { eventError: event.error, debugLabel })

      emitStatus(options, isCancelled ? 'cancelled' : 'error', {
        code: error.code,
        message: error.message,
        eventError: event.error,
        text: normalizedText,
        debugLabel,
      })
      settleSpeech(speech, 'reject', error)
    }

    debugLog('speak', {
      debugLabel,
      text: normalizedText,
      voice: serializeVoice(selectedVoice),
      allowFallbackVoice,
    })

    synth.speak(utterance)
    if (synth.paused) synth.resume?.()
  })
}
