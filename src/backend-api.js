const origin = import.meta.env.VITE_LUDO_API_URL ?? 'http://127.0.0.1:8000'

export class BackendUnavailable extends Error {}

/** @param {{ method?: string, data?: unknown, token?: string, timeout?: number }} [options] */
export async function backend(path, options = {}) {
  if (import.meta.env.MODE === 'pages') throw new BackendUnavailable('Using browser profiles on GitHub Pages')
  const { method = 'GET', data, token, timeout = 2200 } = options
  let response
  try {
    response = await fetch(origin + '/api' + path, {
      method, signal: AbortSignal.timeout(timeout),
      headers: {
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
  } catch {
    throw new BackendUnavailable('Local account service unavailable')
  }
  if ([502, 503, 504].includes(response.status)) throw new BackendUnavailable('Local account service unavailable')
  if (response.status === 204) return null
  const result = await response.json()
  if (!response.ok) {
    const error = new Error(typeof result.detail === 'string' ? result.detail : 'Check the information you entered.')
    throw Object.assign(error, { status: response.status })
  }
  return result
}
