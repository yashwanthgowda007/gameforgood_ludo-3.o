export async function directorProxy(req, res) {
  const reply = (status, body, device = null) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      ...(['CPU', 'GPU', 'iGPU', 'NPU'].includes(device) ? { 'X-Ludo-Device-Label': device } : {}) })
    res.end(JSON.stringify(body))
  }
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host ?? '') ||
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host))
    return reply(403, { error: 'Local director only' })
  if (req.method !== 'POST') return reply(405, { error: 'POST required' })
  if (req.headers['content-type'] !== 'application/json') return reply(415, { error: 'JSON required' })
  if (Number(req.headers['content-length']) > 4096) return reply(413, { error: 'Board too large' })
  try {
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 4096) return reply(413, { error: 'Board too large' })
    }
    const upstreamUrl = new URL('http://127.0.0.1:8000/api/director/event')
    const match = new URL(req.url, 'http://localhost').searchParams.get('match_id')
    if (match) upstreamUrl.searchParams.set('match_id', match)
    const upstream = await fetch(upstreamUrl, {
      method: 'POST', body, headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2500),
    })
    return reply(upstream.status, await upstream.json(), upstream.headers.get('X-Ludo-Device-Label'))
  } catch {
    return reply(503, { error: 'Local AI Director unavailable' })
  }
}
