import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const workerPath = fileURLToPath(new URL('./game-master/worker.py', import.meta.url))
const envPython = fileURLToPath(new URL(
  process.platform === 'win32' ? './.venv-openvino/Scripts/python.exe' : './.venv-openvino/bin/python',
  import.meta.url,
))
let worker, device, active, id = 0, retryAfter = 0

function finish(result = null) {
  if (!active) return
  const { resolve, timer } = active
  active = null
  clearTimeout(timer)
  resolve(result)
}

function begin() {
  const child = spawn(process.env.LUDO_OPENVINO_PYTHON || (existsSync(envPython) ? envPython : 'python'),
    ['-u', workerPath], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
  worker = child
  device = null
  function failed() {
    if (worker !== child) return
    worker = device = null
    retryAfter = Date.now() + 15_000
    finish()
    child.kill()
  }
  child.once('error', failed)
  child.once('exit', failed)
  child.stdin.on('error', failed)
  createInterface({ input: child.stdout }).on('line', line => {
    if (worker !== child) return
    try {
      const msg = JSON.parse(line)
      if (typeof msg.device === 'string' && /^(CPU|GPU|NPU)(\.\d+)?$/.test(msg.device)) device = msg.device
      if (active && msg.id === active.id) finish(
        Number.isInteger(msg.event) && msg.event >= 0 && msg.event <= 2 ? { event: msg.event, device } : null)
    } catch {
      failed()
    }
  })
  return child
}

function infer(features) {
  if (active || Date.now() < retryAfter) return Promise.resolve(null)
  const child = worker ?? begin()
  const requestId = ++id
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      finish()
      child.kill()
    }, device ? 1000 : 20_000)
    active = { id: requestId, resolve, timer }
    child.stdin.write(JSON.stringify({ id: requestId, features }) + '\n')
  })
}

export async function gameMasterRequest(req, res) {
  const respond = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host ?? ''))
    return respond(403, { error: 'Local inference only' })
  if (req.method !== 'POST') return respond(405, { error: 'POST required' })
  if (req.headers['content-type'] !== 'application/json' ||
      (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) ||
      req.headers['sec-fetch-site'] === 'cross-site')
    return respond(415, { error: 'Same-site JSON required' })
  try {
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 256) return respond(413, { error: 'Request too large' })
    }
    const { features } = JSON.parse(body)
    if (!Array.isArray(features) || features.length !== 4 ||
        !features.every(value => Number.isFinite(value) && value >= 0 && value <= 1))
      return respond(400, { error: 'Invalid match features' })
    const result = await infer(features)
    return respond(result ? 200 : 503, result ?? { error: 'OpenVINO unavailable or busy' })
  } catch {
    if (!res.headersSent) respond(400, { error: 'Invalid request' })
  }
}
