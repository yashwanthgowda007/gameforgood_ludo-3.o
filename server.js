import { rankings, season, profileId } from './ranking.js'
import { createServer } from 'node:http'
import { randomInt, randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { Server } from 'socket.io'
import { DiceReplayError, roll, sanitize } from './src/dice.js'
import { fresh, automatic, advance, canPlay, decisionAction, names, joinOrder, phrases } from './src/rules.js'
import { appearance } from './src/collection.js'
import { gameMasterRequest } from './game-master-service.js'
import { directorProxy } from './director-proxy.js'

const production = process.argv.includes('--production')
const port = Number(
  process.env.PORT ??
    (process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : 5173),
)
const server = createServer()
const io = new Server(server, { maxHttpBufferSize: 32768 })
if (production) {
  const { default: serve } = await import('sirv')
  server.on('request', web(serve('dist', { single: true, dev: true })))
} else {
  const vite = await import('vite')
  const app = await vite.createServer({
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  })
  server.on('request', web(app.middlewares))
}
function web(handler) {
  return (req, res) => {
    if (req.url.split('?')[0] === '/api/ludo-director') return directorProxy(req, res)
    if (req.url === '/api/game-master') return gameMasterRequest(req, res)
    if (!req.url.startsWith('/socket.io/')) handler(req, res)
  }
}
const rooms = new Map()
const lan = Object.values(networkInterfaces())
  .flat()
  .find(
    (n) =>
      !n.internal &&
      n.family === 'IPv4' &&
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address),
  )?.address
const clean = (n) => (typeof n === 'string' ? Array.from(n.trim()).slice(0, 12).join('') : '')
const queue = new Map()
const quickQueue = new Map()
const rankedPlayers = new Set()
let scores
const ladder = () => (scores ??= rankings())
const unrankedStats = { rating: 1000, games: 0, wins: 0, streak: 0, tier: 'Gold' }
function rankStats(id, month) {
  try {
    return ladder().stats(id, month)
  } catch {
    return unrankedStats
  }
}
const reconnectMs = 60000
function createRoom(rules, ranked = false) {
  let code
  do {
    code = String(randomInt(1000000)).padStart(6, '0')
  } while (rooms.has(code))
  const r = {
    code,
    state: fresh(rules),
    started: false,
    host: 0,
    seats: Array(4).fill(null),
    ranked,
    matchId:randomUUID(),
    month: season(),
    deadline: null,
  }
  rooms.set(code, r)
  return r
}
function broadcast(r) {
  io.to(r.code).emit('sync', {
    serverTime: Date.now(),
    deadline: r.deadline,
    code: r.code,
    state: r.state,
    host: r.host,
    started: r.started,
    startedAt: r.startedAt,
    ranked: r.ranked,
    quick: Boolean(r.quick),
    matchId:r.matchId,
    rematchReady: [...(r.rematchReady ?? [])],
    lan,
    players: r.seats.map((seat, p) => ({
      name: seat?.name || r.matchNames?.[p] || names[p],
      online: !!seat?.id,
      bot: !seat?.id,
      reconnectUntil: seat?.until || null,
      voice: !!seat?.voice,
      appearance:seat?.appearance??appearance(null),
      stats: r.ranked && seat ? rankStats(seat.profile, r.month) : null,
    })),
  })
}
function cancelTurnTimer(r) {
  clearTimeout(r.timer?.handle)
  r.timer = null
}
function release(r) {
  cancelTurnTimer(r)
  for (const user of r.seats)
    if (user) {
      clearTimeout(user.expiry)
      if (r.ranked && !r.finished) rankedPlayers.delete(user.profile)
    }
  rooms.delete(r.code)
}
function finish(r, winner, forfeit = false) {
  if (r.finished) return
  r.finished = true
  if (forfeit)
    r.state = {
      ...r.state,
      seq: r.state.seq + 1,
      phase: 'won',
      turn: winner,
      forfeit: true,
      event: null,
    }
  r.deadline = null
  cancelTurnTimer(r)
  if (r.ranked) {
    try {
      ladder().finish(r.seats, winner, r.month)
    } catch (error) {
      console.error('Unable to save ranked result:', error.message)
    } finally {
      for (const p of [0, 2]) rankedPlayers.delete(r.seats[p].profile)
    }
  }
}
function schedule(r, retryDelay = 0) {
  if (!r.started || r.finished || !r.seats.some((u) => u?.id)) return cancelTurnTimer(r)
  const s = r.state
  const deciding = s.phase === 'roll' || s.phase === 'choose'
  const owner = deciding ? r.seats[s.turn]?.id ?? null : null
  if (r.timer?.state === s && r.timer.owner === owner) return
  cancelTurnTimer(r)
  const task = automatic(s, !r.seats[s.turn]?.id)
  if (!task && !r.deadline) return
  const due = task ? (deciding ? Date.now() : s.event.startAt) + task[0] : r.deadline
  const scheduled = { state: s, owner }
  r.timer = scheduled
  scheduled.handle = setTimeout(() => {
    if (r.timer !== scheduled || r.state !== s) return
    update(r, task ? task[1] : decisionAction(s, 'expert'))
  }, Math.max(retryDelay, due - Date.now()))
}
function publish(r) {
  broadcast(r)
  schedule(r)
}
function start(r) {
  cancelTurnTimer(r)
  r.matchNames = r.seats.map((seat, p) => seat?.name || names[p])
  r.rematchReady = new Set()
  r.state = fresh(r.state.rules)
  r.started = true
  r.startedAt = Date.now()
  r.finished = false
  r.matchId=randomUUID()
  r.remaining = 0
  r.deadline = Date.now() + r.state.rules.seconds * 1000
  publish(r)
}
function update(r, a) {
  const now = Date.now()
  const previous = r.state
  if (a.type !== 'tick' && !canPlay(previous, a)) return { ok: false }
  cancelTurnTimer(r)
  let state
  try {
    state = advance(previous, a, (p, input, pieces) => roll(p, input, pieces, randomInt))
  } catch (error) {
    if (!(error instanceof DiceReplayError)) throw error
    schedule(r, 550)
    return { ok: false, retry: true }
  }
  if (state === previous) {
    schedule(r)
    return { ok: false }
  }
  const bot = !r.seats[state.turn]?.id
  if (state.phase === 'throw') r.remaining = Math.max(0, r.deadline - now)
  r.deadline = null
  if (['throw', 'moving', 'skip'].includes(state.phase)) {
    state.event.startAt = Date.now() + (state.phase === 'throw' ? 105 : 0)
    state.event.pace ??= bot ? 1.45 : 1
  }
  if (state.phase === 'roll') r.deadline = Date.now() + state.rules.seconds * 1000
  if (state.phase === 'choose') r.deadline = Date.now() + r.remaining
  r.state = state
  if (state.phase === 'won') finish(r, state.turn)
  publish(r)
  return { ok: true }
}
function expireSeat(r, p, player) {
  if (r.seats[p] !== player || player.id || !rooms.has(r.code)) return
  if (r.ranked && !r.finished) {
    if (!r.seats.some((u) => u?.id)) {
      if (r.seats.every((u) => !u || u.until <= Date.now())) release(r)
      return
    }
    finish(r, (p + 2) % 4, true)
  }
  if (!r.ranked) r.seats[p] = null
  else {
    player.until = null
    player.token = null
  }
  if (!r.seats.some((u) => u?.id || u?.until > Date.now())) release(r)
  else publish(r)
}
function matchQueue() {
  for (const [key, a] of queue) {
    const range = 100 + Math.floor((Date.now() - a.since) / 5000) * 75
    const candidates = [...queue.values()].filter(
      (b) => b !== a && Math.abs(a.rating - b.rating) <= range,
    )
    const b = candidates.sort((x, y) => Math.abs(x.rating - a.rating) - Math.abs(y.rating - a.rating))[0]
    if (!b) continue
    queue.delete(key)
    queue.delete(b.profile)
    const r = createRoom({ format: 'duel', difficulty: 'expert' }, true)
    for (const [entry, p] of [
      [a, 0],
      [b, 2],
    ]) {
      rankedPlayers.add(entry.profile)
      entry.attach(r, p)
    }
    start(r)
  }
}
setInterval(matchQueue, 1000).unref()
io.on('connection', (socket) => {
  socket.on('clock', (reply) => {
    if (typeof reply === 'function') reply(Date.now())
  })
  let room,
    seat,
    queued,
    last = 0
  function attach(r, p, user) {
    room = r
    seat = p
    queued = null
    clearTimeout(user.expiry)
    user.id = socket.id
    user.until = null
    user.voice = false
    r.seats[p] = user
    if (r.host < 0) r.host = p
    socket.join(r.code)
  }
  function leave(drop = true) {
    if (queued) queue.delete(queued)
    quickQueue.delete(socket.id)
    queued = null
    const r = room
    if (!r) return
    room = null
    const player = r.seats[seat]
    r.rematchReady?.delete(seat)
    socket.leave(r.code)
    player.id = null
    player.voice = false
    if (r.host === seat) r.host = r.seats.findIndex((u) => u?.id)
    if (drop) return expireSeat(r, seat, player)
    const p = seat
    player.until = Date.now() + reconnectMs
    player.expiry = setTimeout(() => expireSeat(r, p, player), reconnectMs)
    publish(r)
  }
  socket.on('leaderboard', (key, reply) => {
    const id = profileId(key)
    if (!id || typeof reply !== 'function') return
    try {
      reply(ladder().board(id, season()))
    } catch {
      reply(null)
    }
  })
  socket.on('enter', (data, reply) => {
    if (typeof reply !== 'function') return
    if (
      !data ||
      room ||
      queued || quickQueue.has(socket.id) ||
      typeof data.token !== 'string' ||
      data.token.length < 16 ||
      data.token.length > 200
    )
      return reply({ error: 'Invalid session.' })
    const user = { token: data.token, name: clean(data.name), appearance:appearance(data.appearance) }
    const code = clean(data.code)
    if (data.quick === true && !code) {
      const format = fresh(data.rules ?? {}).rules.format
      quickQueue.set(socket.id, {
        format,
        attach(r, p) {
          attach(r, p, { ...user, name: user.name || names[p] })
          socket.emit('matched', { code: r.code, seat: p })
        },
      })
      const order = joinOrder(format)
      const group = [...quickQueue.entries()].filter(([, entry]) => entry.format === format).slice(0, order.length)
      reply({ queued: true, seats: order.length })
      if (group.length === order.length) {
        const match = createRoom({ format })
        match.quick = true
        group.forEach(([id, entry], i) => {
          quickQueue.delete(id)
          entry.attach(match, order[i])
        })
        start(match)
      }
      return
    }
    if (data.ranked === true && !code) {
      const profile = profileId(data.profile)
      if (!profile || rankedPlayers.has(profile) || queue.has(profile))
        return reply({ error: 'This profile is already playing or queued.' })
      let stats
      try {
        stats = ladder().stats(profile)
      } catch {
        return reply({ error: 'Ranked standings are temporarily unavailable.' })
      }
      queued = profile
      queue.set(profile, {
        profile,
        rating: stats.rating,
        since: Date.now(),
        attach(r, p) {
          attach(r, p, { ...user, profile, name: user.name || names[p] })
          socket.emit('matched', { code: r.code, seat: p })
        },
      })
      reply({ queued: true, stats })
      matchQueue()
      return
    }
    const r = code ? rooms.get(code) : createRoom(data.rules ?? {})
    if (!r) return reply({ error: 'Room not found. Check the six-digit code.' })
    let p = r.seats.findIndex((u) => u?.token === data.token && !u.id && u.until > Date.now())
    if (p < 0 && !r.started) p = joinOrder(r.state.rules.format).find((i) => !r.seats[i]) ?? -1
    if (p < 0)
      return reply({
        error: r.started ? 'The seat is locked or the reconnect window expired.' : 'Room is full.',
      })
    attach(r, p, r.seats[p] ?? user)
    reply({ seat: p, code: r.code })
    if (
      r.ranked &&
      !r.finished &&
      r.seats[(p + 2) % 4].until &&
      r.seats[(p + 2) % 4].until <= Date.now()
    )
      finish(r, p, true)
    publish(r)
  })
  socket.on('rules', (rules) => {
    if (!room || room.started || seat !== room.host || !rules || typeof rules !== 'object') return
    const next = fresh({ ...room.state.rules, ...rules })
    if (room.seats.some((u, p) => u && !next.pieces[p].length)) return broadcast(room)
    room.state = next
    broadcast(room)
  })
  socket.on('start', () => {
    if (room && !room.ranked && seat === room.host && !room.started) start(room)
  })
  socket.on('rematch', (matchId, reply) => {
    const ok = Boolean(room?.finished && room.matchId === matchId && !room.ranked && !room.quick)
    if (ok) {
      if (seat === room.host) start(room)
      else {
        room.rematchReady.add(seat)
        broadcast(room)
      }
    }
    if (typeof reply === 'function') reply({ ok })
  })
  socket.on('action', (a, reply) => {
    const respond = typeof reply === 'function' ? reply : () => {}
    if (
      !room?.started ||
      room.finished ||
      room.state.turn !== seat ||
      a?.matchId !== room.matchId ||
      a?.seq !== room.state.seq ||
      !['roll', 'move'].includes(a.type) ||
      !room.deadline ||
      Date.now() >= room.deadline
    )
      return respond({ ok: false })
    respond(update(room, { type: a.type, i: a.i, input: sanitize(a.input) }))
  })
  socket.on('restart', (matchId) => {
    if (room?.started && room.matchId === matchId && !room.ranked && !room.quick && seat === room.host) start(room)
  })
  for (const [channel, length] of Object.entries({ emote: 7, phrase: phrases.length })) {
    socket.on(channel, (i) => {
      if (room && Date.now() - last > 650 && Number.isInteger(i) && i >= 0 && i < length && !(channel==='emote'&&i===6&&room.seats[seat]?.appearance?.emote!=='victory_confetti')) {
        io.to(room.code).emit(channel, seat, i)
        last = Date.now()
      }
    })
  }
  socket.on('voice', (enabled) => {
    if (!room || typeof enabled !== 'boolean') return
    room.seats[seat].voice = enabled
    broadcast(room)
  })
  socket.on('appearance',value=>{
    if(!room||!room.seats[seat])return
    room.seats[seat].appearance=appearance(value)
    broadcast(room)
  })
  socket.on('signal', (data) => {
    if (!room || !room.seats[seat]?.voice || !Number.isInteger(data?.to) || data.to === seat) return
    const peer = room.seats[data.to]
    if (!peer?.id || !peer.voice) return
    if (data.description && !['offer', 'answer'].includes(data.description.type)) return
    io.to(peer.id).emit('signal', {
      from: seat,
      description: data.description,
      candidate: data.candidate,
    })
  })
  socket.on('leave', () => leave())
  socket.on('disconnect', () => leave(false))
})
server.listen(port, '0.0.0.0', () => {
  const address = server.address()
  if (address && typeof address === 'object')
    console.log('Ludo 3.0 ready on http://localhost:' + address.port)
})
