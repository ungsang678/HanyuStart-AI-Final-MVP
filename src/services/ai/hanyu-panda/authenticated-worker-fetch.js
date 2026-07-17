function cleanString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function createLifecycleError({
  code = 'aborted',
  message = 'Authenticated Worker request stopped',
} = {}) {
  const error = new Error(message)
  error.name = code === 'timeout'
    ? 'TimeoutError'
    : 'AbortError'
  error.code = code
  return error
}

function createAuthenticationError(code = 'authentication_required') {
  const error = new Error('An authenticated Firebase session is required.')
  error.name = 'AuthenticationError'
  error.code = code
  return error
}

function isLifecycleError(error, signal = null) {
  return Boolean(
    signal?.aborted
    || error?.name === 'AbortError'
    || error?.name === 'TimeoutError'
    || error?.code === 'aborted'
    || error?.code === 'timeout',
  )
}

function remainingDeadlineMs(deadlineAt, now = Date.now()) {
  const parsed = Number(deadlineAt)
  if (!Number.isFinite(parsed)) return null
  return Math.max(0, Math.floor(parsed - now))
}

function throwIfRequestEnded(signal, deadlineAt, now = Date.now()) {
  if (signal?.aborted) {
    throw signal.reason || createLifecycleError()
  }

  const remaining = remainingDeadlineMs(deadlineAt, now)
  if (remaining === 0) {
    throw createLifecycleError({
      code: 'timeout',
      message: 'Authenticated Worker request deadline exceeded',
    })
  }
}

function awaitWithRequestLifecycle(
  promise,
  {
    signal = null,
    deadlineAt = null,
    now = Date.now,
  } = {},
) {
  throwIfRequestEnded(signal, deadlineAt, now())

  return new Promise((resolve, reject) => {
    let settled = false
    let timeoutId = null

    const cleanup = () => {
      if (timeoutId) clearTimeout(timeoutId)
      signal?.removeEventListener?.('abort', onAbort)
    }

    const finish = (callback, value) => {
      if (settled) return
      settled = true
      cleanup()
      callback(value)
    }

    const onAbort = () => {
      finish(
        reject,
        signal?.reason || createLifecycleError(),
      )
    }

    signal?.addEventListener?.('abort', onAbort, { once: true })

    const remaining = remainingDeadlineMs(deadlineAt, now())
    if (remaining !== null) {
      timeoutId = setTimeout(() => {
        finish(
          reject,
          createLifecycleError({
            code: 'timeout',
            message: 'Authenticated Worker request deadline exceeded',
          }),
        )
      }, Math.max(1, remaining))
    }

    Promise.resolve(promise).then(
      (value) => finish(resolve, value),
      (error) => finish(reject, error),
    )
  })
}

async function getDefaultCurrentUser() {
  const { firebaseAuth } = await import('../../firebase/firebase-app.js')
  return firebaseAuth.currentUser
}

async function readFirebaseIdToken(
  user,
  forceRefresh,
  lifecycle,
) {
  if (!user || typeof user.getIdToken !== 'function') {
    throw createAuthenticationError()
  }

  try {
    const token = await awaitWithRequestLifecycle(
      user.getIdToken(forceRefresh),
      lifecycle,
    )

    if (!cleanString(token)) {
      throw createAuthenticationError('firebase_token_unavailable')
    }

    return token
  } catch (error) {
    if (isLifecycleError(error, lifecycle.signal)) throw error
    if (error?.name === 'AuthenticationError') throw error
    throw createAuthenticationError('firebase_token_unavailable')
  }
}

function buildAuthenticatedHeaders(headers, token, requestId) {
  const result = new Headers(headers || {})
  result.set('Authorization', `Bearer ${token}`)
  result.set('Content-Type', 'application/json')

  const normalizedRequestId = cleanString(requestId)
    || cleanString(result.get('X-Request-ID'))

  if (normalizedRequestId) {
    result.set('X-Request-ID', normalizedRequestId)
  }

  return result
}

/**
 * Fetch a protected Hanyu Panda Worker route with one Firebase token-refresh
 * retry. Both attempts share the caller's request id, body, signal and
 * absolute deadline; tokens are never cached outside the Firebase SDK.
 */
export async function authenticatedWorkerFetch(
  url,
  init = {},
  {
    fetchImpl = globalThis.fetch,
    getCurrentUser = getDefaultCurrentUser,
    requestId = null,
    deadlineAt = null,
    now = Date.now,
  } = {},
) {
  if (typeof fetchImpl !== 'function') {
    const error = new Error('Worker fetch is unavailable.')
    error.code = 'fetch_unavailable'
    throw error
  }

  const lifecycle = {
    signal: init.signal || null,
    deadlineAt,
    now,
  }

  throwIfRequestEnded(lifecycle.signal, deadlineAt, now())

  let user
  try {
    user = await awaitWithRequestLifecycle(
      getCurrentUser(),
      lifecycle,
    )
  } catch (error) {
    if (isLifecycleError(error, lifecycle.signal)) throw error
    throw createAuthenticationError()
  }

  const requestWithToken = async (forceRefresh) => {
    throwIfRequestEnded(lifecycle.signal, deadlineAt, now())

    const token = await readFirebaseIdToken(
      user,
      forceRefresh,
      lifecycle,
    )

    throwIfRequestEnded(lifecycle.signal, deadlineAt, now())

    return awaitWithRequestLifecycle(
      fetchImpl(url, {
        ...init,
        headers: buildAuthenticatedHeaders(
          init.headers,
          token,
          requestId,
        ),
      }),
      lifecycle,
    )
  }

  const response = await requestWithToken(false)
  if (response?.status !== 401) return response

  return requestWithToken(true)
}

export const __test__ = Object.freeze({
  awaitWithRequestLifecycle,
  buildAuthenticatedHeaders,
  createAuthenticationError,
  remainingDeadlineMs,
  throwIfRequestEnded,
})
