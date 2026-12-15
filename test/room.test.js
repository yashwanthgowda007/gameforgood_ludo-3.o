import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vec3 } from 'cannon-es'
import { faceAxes } from '../src/dice.js'
import { legal } from '../src/rules.js'
import { io } from 'socket.io-client'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'

test('private room validates host, turn, throw replay and reconnect', { timeout: 15000 }, async (t) => {
  const server = spawn(process.execPath, ['server.js', '--production'], {
    windowsHide: true,
    env: { ...process.env, PORT: '0' },
  })
  t.after(() => server.kill())
  const [out] = await once(server.stdout, 'data')
  const port = out.toString().match(/localhost:(\d+)/)[1]
  async function enter(id, code) {
    const client = io('http://127.0.0.1:' + port, { forceNew: true })
    t.after(() => client.disconnect())
    const user = { client }
    client.on('sync', (s) => (user.room = s))
    await once(client, 'connect')
    user.reply = await client
      .timeout(3500)
      .emitWithAck('enter', { code, token: 'guest' + id + '123456789abc' })
    return user
  }
  const host = await enter(0)
  const code = host.reply.code
  assert.match(code, /^\d{6}$/)
  const guest = await enter(1, code)
  const third = await enter(2, code)
  const fourth = await enter(3, code)
  const seats = [host, guest, third, fourth]
  const gesture = once(host.client, 'emote')
  guest.client.emit('emote', 5)
  assert.deepEqual(await gesture, [1, 5])
  assert.equal(host.room.state.seq, 0)
  guest.client.emit('start')
  guest.client.emit('rules', { threeSixes: false })
  await wait(125)
  assert.equal(host.room.started, false)
  assert.equal(host.room.state.rules.threeSixes, true)
  const updated = Promise.all(seats.map((v) => once(v.client, 'sync')))
  host.client.emit('rules', { threeSixes: false })
  await updated
  for (const v of seats) assert.equal(v.room.state.rules.threeSixes, false)
  const started = once(guest.client, 'sync')
  host.client.emit('start')
  await started
  assert.equal(guest.room.started, true)
  assert.ok(guest.room.deadline - guest.room.serverTime > 19500)
  const matchId = host.room.matchId
  host.client.emit('rules', { threeSixes: true })
  guest.client.emit('action', { type: 'roll', seq: 0, matchId })
  await wait(130)
  assert.equal(host.room.state.seq, 0)
  assert.equal(guest.room.state.rules.threeSixes, false)
  const next = Promise.all(seats.map((v) => once(v.client, 'sync')))
  host.client.emit('action', {
    type: 'roll',
    seq: 0,
    matchId,
    face: 99,
    seed: 42,
    frames: [],
    input: { power: 33, angle: -2, spin: 0.75 },
  })
  host.client.emit('action', { type: 'roll', seq: 0, matchId, face: 5 })
  await next
  assert.equal(guest.room.state.seq, 1)
  assert.deepEqual(guest.room.state, host.room.state)
  const { face, event } = host.room.state
  assert.equal(event.params.spin, 0.75)
  assert.ok(event.params.power <= 1 && event.params.angle >= -1)
  assert.equal(event.seed, undefined)
  assert.ok(event.startAt >= host.room.serverTime - 5)
  assert.ok(event.frames.length > 40)
  assert.ok(
    new Quaternion(...event.frames.at(-1).slice(3)).vmult(new Vec3(...faceAxes[face - 1])).y > 0.999,
  )
  for (const v of seats) assert.deepEqual(v.room.state, host.room.state)
  const left = once(host.client, 'sync')
  guest.client.disconnect()
  await left
  assert(host.room.players[1].bot)
  const back = await enter(1, code)
  assert.equal(back.reply.seat, 1)
  await wait(100)
  assert(!host.room.players[1].bot)
  assert.deepEqual(back.room.state, host.room.state)
  const after = await Promise.all([host, back, third, fourth].map((v) => once(v.client, 'sync')))
  for (const [r] of after) {
    assert.equal(r.state.face, face)
    assert.equal(r.state.seq, 2)
    assert.deepEqual(r.state.event.settled, event.frames.at(-1))
    assert.deepEqual(r.state.lastDie, event.frames.at(-1))
    assert.ok(r.serverTime >= event.startAt + event.duration - 5)
  }
  const restarted = once(host.client, 'sync')
  host.client.emit('restart', matchId)
  const [freshRoom] = await restarted
  assert.notEqual(freshRoom.matchId, matchId)
  assert.equal(freshRoom.state.seq, 0)
  assert.equal(freshRoom.state.face, null)
  assert.equal(freshRoom.state.phase, 'roll')
  assert.deepEqual(await host.client.timeout(2000).emitWithAck('action', {
    type: 'roll', seq: 0, matchId,
  }), { ok: false })
  assert.equal(host.room.state.seq, 0)
  assert.deepEqual(await host.client.timeout(2000).emitWithAck('action', {
    type: 'roll', seq: 0, matchId: freshRoom.matchId,
  }), { ok: true })
  assert.equal(host.room.state.seq, 1)
})

test('a ranked forfeit publishes one terminal result and clears its deadline', { timeout: 12000 }, async (t) => {
  const server = spawn(process.execPath, ['server.js', '--production'], {
    windowsHide: true,
    env: { ...process.env, PORT: '0', LUDO_DB: ':memory:' },
  })
  t.after(() => server.kill())
  const [out] = await once(server.stdout, 'data')
  const port = out.toString().match(/localhost:(\d+)/)[1]
  const clients = ['a', 'b'].map(() => io('http://127.0.0.1:' + port, { forceNew: true }))
  clients.forEach((client) => t.after(() => client.disconnect()))
  await Promise.all(clients.map((client) => once(client, 'connect')))
  const ready = Promise.all(clients.map((client) => once(client, 'sync')))
  for (const [i, client] of clients.entries()) {
    const result = await client.timeout(3000).emitWithAck('enter', {
      token: ('guest' + i).repeat(5), ranked: true, profile: ['a', 'b'][i].repeat(48),
    })
    assert.equal(result.queued, true)
  }
  const [[start]] = await ready
  const won = once(clients[0], 'sync')
  clients[1].emit('leave')
  const [end] = await won
  assert.equal(end.matchId, start.matchId)
  assert.equal(end.state.phase, 'won')
  assert.equal(end.state.turn, 0)
  assert.equal(end.state.forfeit, true)
  assert.equal(end.deadline, null)
  const board = await clients[0].timeout(2000).emitWithAck('leaderboard', 'a'.repeat(48))
  assert.equal(board.me.games, 1)
  assert.equal(board.me.wins, 1)
  assert.deepEqual(await clients[0].timeout(2000).emitWithAck('action', {
    matchId: end.matchId, seq: end.state.seq, type: 'roll',
  }), { ok: false })
})

test('reclaiming a bot seat and acting near a deadline leave exactly one turn in flight', { timeout: 26000 }, async (t) => {
  const server = spawn(process.execPath, ['server.js', '--production'], {
    windowsHide: true, env: { ...process.env, PORT: '0' },
  })
  t.after(() => server.kill())
  const [out] = await once(server.stdout, 'data')
  const url = 'http://127.0.0.1:' + out.toString().match(/localhost:(\d+)/)[1]
  async function enter(token, code) {
    const c = io(url, { forceNew: true })
    t.after(() => c.disconnect())
    await once(c, 'connect')
    const reply = await c.timeout(2000).emitWithAck('enter', { token, code, rules: { format: 'blitzDuel', seconds: 15 } })
    assert.ok(reply.code)
    return [c, reply.code]
  }
  const token = 'red-seat-0123456789'
  let [red, code] = await enter(token)
  const [yellow] = await enter('yellow-seat-0123456789', code)
  const states = []
  yellow.on('sync', (r) => states.push(r))
  async function until(predicate) {
    while (!states.some(predicate)) await once(yellow, 'sync')
    return states.find(predicate)
  }
  red.emit('start')
  const start = await until((r) => r.started)
  red.disconnect()
  await until((r) => r.players[0].bot)
  ;[red] = await enter(token, code)
  await until((r) => r.players[0].online && states.indexOf(r) > states.indexOf(start))
  const act = (client, seq, type, i) => client.timeout(2000).emitWithAck('action', { matchId: start.matchId, seq, type, i })
  await wait(Math.max(0, start.deadline - Date.now() - 800))
  assert.ok(states.every((r) => r.state.seq === 0))
  assert.deepEqual(await act(yellow, 0, 'roll'), { ok: false })
  assert.deepEqual(await act(red, 0, 'move', 0), { ok: false })
  const rolls = await Promise.all([act(red, 0, 'roll'), act(red, 0, 'roll')])
  assert.deepEqual(rolls, [{ ok: true }, { ok: false }])
  const flight = await until((r) => r.state.seq === 1)
  assert.equal(flight.deadline, null)
  assert.deepEqual(await act(red, 1, 'move', 0), { ok: false })
  const choose = await until((r) => r.state.seq === 2)
  assert.equal(choose.state.phase, 'choose')
  assert.ok(choose.serverTime >= flight.state.event.startAt + flight.state.event.duration / flight.state.event.pace - 5)
  assert.ok(choose.serverTime > start.deadline)
  const i = legal(choose.state)[0]
  assert.deepEqual(await Promise.all([act(red, 2, 'move', i), act(red, 2, 'move', i)]), [{ ok: true }, { ok: false }])
  const hop = await until((r) => r.state.seq === 3)
  assert.equal(hop.deadline, null)
  assert.deepEqual(await act(red, 3, 'move', i), { ok: false })
  const next = await until((r) => r.state.seq === 4)
  assert.equal(next.state.phase, 'roll')
  assert.ok(next.deadline > choose.deadline)
  await wait(Math.max(0, choose.deadline - Date.now()) + 150)
  assert.equal(states.at(-1).state.seq, 4)
  assert.equal(states.at(-1).state.matchStats[0].rolls, 1)
})

test('Classic room publishes one podium and starts a fresh host-approved rematch', { timeout: 10000 }, async (t) => {
  const server = spawn(process.execPath, ['--experimental-test-module-mocks', 'test/fixtures/podium-room.js', '--production'], {
    windowsHide: true, env: { ...process.env, PORT: '0' },
  })
  t.after(() => server.kill())
  const [out] = await once(server.stdout, 'data')
  const port = out.toString().match(/localhost:(\d+)/)[1]
  const clients = ['Host', 'Winner'].map(() => io('http://127.0.0.1:' + port, { forceNew: true }))
  clients.forEach((c) => t.after(() => c.disconnect()))
  await Promise.all(clients.map((c) => once(c, 'connect')))
  const [host, guest] = clients
  const { code } = await host.emitWithAck('enter', { token: 'host'.repeat(5), name: 'Host' })
  await guest.emitWithAck('enter', { code, token: 'guest'.repeat(5), name: 'Winner' })
  function until(client, predicate) {
    return new Promise((resolve) => {
      function receive(room) {
        if (!predicate(room)) return
        client.off('sync', receive)
        resolve(room)
      }
      client.on('sync', receive)
    })
  }
  const started = until(host, (r) => r.started)
  host.emit('start')
  const { matchId, state } = await started
  const results = Promise.all(clients.map((c) => until(c, (r) => r.state.phase === 'won')))
  assert.deepEqual(await host.emitWithAck('action', { matchId, seq: state.seq, type: 'move', i: 3 }), { ok: true })
  const [a, b] = await results
  assert.deepEqual(a.state, b.state)
  assert.deepEqual(a.state.finishOrder, [1, 3, 0, 2])
  assert.equal(a.state.turn, 1)
  assert.equal(a.deadline, null)
  const ready = until(host, (r) => r.rematchReady.includes(1))
  assert.deepEqual(await guest.emitWithAck('rematch', matchId), { ok: true })
  assert.equal((await ready).matchId, matchId)
  const departed = until(host, (r) => !r.players[1].online)
  guest.emit('leave')
  assert.equal((await departed).players[1].name, 'Winner')
  const next = until(host, (r) => r.matchId !== matchId)
  assert.deepEqual(await host.emitWithAck('rematch', matchId), { ok: true })
  const rematch = await next
  assert.deepEqual(rematch.rematchReady, [])
  assert.deepEqual(rematch.state.finishOrder, [])
  assert.equal(rematch.state.seq, 0)
  assert.equal(rematch.state.phase, 'roll')
  assert.deepEqual(await host.emitWithAck('rematch', matchId), { ok: false })
})
