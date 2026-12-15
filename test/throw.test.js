import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vec3 } from 'cannon-es'
import { simulate, orient, roll, faceAxes, launch, forecast, sanitize, random } from '../src/dice.js'
import { gesture } from '../src/controls.js'
import { advance, fresh, placements } from '../src/rules.js'

function up(frame, face) {
  return new Quaternion(...frame.slice(3)).vmult(new Vec3(...faceAxes[face - 1])).y
}

test('all 36 face alignments preserve the original cube motion', () => {
  for (let from = 1; from <= 6; from++) {
    const initial = new Quaternion().setFromEuler(0.54, 1.61, -0.71)
    const q = new Quaternion().setFromVectors(new Vec3(...faceAxes[from - 1]), new Vec3(0, 1, 0))
    const frames = [
      [1, 2, 3, ...initial.toArray()],
      [2, 3, 4, ...q.toArray()],
    ]
    for (let to = 1; to <= 6; to++) {
      const result = orient(frames, from, to)
      assert.ok(up(result.at(-1), to) > 0.9999)
      const rot = new Quaternion(...result[0].slice(3))
      const end = new Quaternion(...result[1].slice(3))
      const delta = rot.inverse().mult(initial).mult(q.inverse()).mult(end)
      assert.ok(Math.abs(delta.w) > 0.9999)
      assert.deepEqual(result[0].slice(0, 3), frames[0].slice(0, 3))
    }
  }
})
test('swipes control the launch and the forecast follows the simulated flight', () => {
  const gentle = gesture(0, -20, 0, 200, 200, 1)
  const hard = gesture(110, -200, -1500, 200, 200, 1)
  assert.equal(hard.spin, -1)
  assert.ok(hard.power > gentle.power && hard.angle < gentle.angle)
  assert.notDeepEqual(launch(0, gentle), launch(0, hard))
  assert.deepEqual(sanitize({ power: NaN, angle: '4', spin: Infinity }), sanitize())
  const sim = simulate(0, 392, hard)
  const path = forecast(0, hard)
  for (let i = 1; i < 11; i++) assert.deepEqual(path[i], sim.frames[i * 2].slice(0, 3))
})
test('a cocked die near a token recovers with a physical nudge', () => {
  const pieces = fresh().pieces
  pieces[1] = [35, 39, 42, 26]
  const sim = simulate(0, 440, {}, placements(pieces))
  assert.ok(sim.nudges.length && sim.tokenHits && sim.settled)
  assert.ok(up(sim.frames.at(-1), sim.face) > 0.9998)
  const j = sim.nudges[0]
  assert.ok(Math.max(...faceAxes.map((_, i) => up(sim.frames[j - 1], i + 1))) < Math.cos(Math.PI / 12))
  assert.ok(sim.sleeping && sim.restSteps >= 24)
  assert.ok(sim.frames[j + 4][1] > sim.frames[j][1])
})
test('each draw is independent of player gesture and retry count', () => {
  const rng = random(82)
  for (let i = 0; i < 24; i++) {
    let draws = 0
    const draw = (n) => {
      if (n === 6) {
        draws++
        return i % 6
      }
      return Math.floor(rng() * n)
    }
    const replay = roll(
      i % 4,
      { power: i % 2, angle: Math.sin(i), spin: Math.cos(i) },
      fresh().pieces,
      draw,
    )
    assert.equal(replay.face, (i % 6) + 1)
    assert.equal(draws, 1)
    assert.deepEqual(replay.nudges, [])
    assert.ok(replay.duration <= 3500)
    assert.ok(up(replay.frames.at(-1), replay.face) > 0.9997)
    assert.ok(replay.frames.every((f) => f.every(Number.isFinite)))
  }
})

test('a candidate that needs a visible recovery kick is replaced before playback', () => {
  const rng = random(86)
  let attempts = 0
  const pieces = fresh().pieces
  pieces[1] = [35, 39, 42, 26]
  const replay = roll(0, {}, pieces, (limit) => {
    if (limit === 6) return 3
    if (attempts++ === 0) return 440
    return Math.floor(rng() * limit)
  })
  assert.ok(attempts > 1)
  assert.equal(replay.face, 4)
  assert.deepEqual(replay.nudges, [])
  assert.ok(up(replay.frames.at(-1), 4) > 0.9997)
})

test('flat rest sleeps after 200 ms and the shallow-tilt regression receives no impulse', () => {
  const spots = placements(fresh().pieces)
  const clean = simulate(0, 8, {}, spots)
  assert.ok(clean.settled && clean.sleeping)
  assert.equal(clean.restSteps, 24)
  assert.deepEqual(clean.nudges, [])
  const tilt = simulate(2, 2, {}, spots)
  assert.deepEqual(tilt.nudges, [])
  assert.ok(tilt.frames.length <= 211)
})

test('a bounded physical fallback lands on a clear lane or a vacated pedestal without redrawing the result', () => {
  for (const blocked of [false, true]) {
    const pieces = fresh().pieces
    if (blocked) pieces[0][0] = 53
    let attempts = 0, draws = 0
    const replay = roll(0, { power: 0.5 }, pieces, (limit) => {
      if (limit === 6) { draws++; return 1 }
      if (limit === 2001) return 1000
      return -Math.imul(attempts++, 0x9e3779b9) >>> 0
    })
    const end = replay.frames.at(-1)
    assert.equal(attempts, 21)
    assert.equal(draws, 1)
    assert.ok(replay.duration <= 3500 && replay.bounces.length > 0)
    assert.ok(up(end, 2) > 0.9997)
    const [x, z] = blocked ? [-5.64, 3.36] : [0, 4]
    assert.ok(Math.hypot(end[0] - x, end[2] - z) < 0.1)
  }
})

test('a blocked throw keeps one settled transform across bonus, pass, finish and restart', () => {
  const settled = [1, 0.724, -2, 0, 0, 0, 1]
  const tick = (s) => advance(s, { type: 'tick' })
  const toss = (s, face) => tick(advance(s, { type: 'roll' }, () => ({ face, frames: [settled, settled], bounces: [], duration: 1100 })))
  let s = toss(fresh({ format: 'duel' }), 3)
  assert.equal(s.phase, 'skip')
  s = tick(s)
  assert.deepEqual(s.lastDie, settled)
  assert.equal(tick(s), s)
  s = toss(s, 6)
  assert.equal(tick(s), s)
  s = advance(s, { type: 'move', i: 0 })
  assert.deepEqual(s.lastDie, settled)
  s = tick(s)
  assert.equal(s.turn, 2)
  assert.deepEqual(s.lastDie, settled)
  s.pieces[2] = [55, 56, 56, 56]
  s = tick(advance(toss(s, 1), { type: 'move', i: 0 }))
  assert.equal(s.phase, 'won')
  assert.deepEqual(s.lastDie, settled)
  assert.equal(s.matchStats[2].rolls, 2)
  assert.equal(fresh().lastDie, undefined)
})
