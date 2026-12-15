import assert from 'node:assert/strict'
import test from 'node:test'
import {
  fresh,
  advance,
  coords,
  legal,
  track,
  automatic,
  placements,
  soleLegalMove,
} from '../src/rules.js'
import { simulate, random } from '../src/dice.js'
const tick = (s) => advance(s, { type: 'tick' })
const roll = (s, face) => tick(advance(s, { type: 'roll' }, () => ({ seed: 4, face, duration: 100 })))
const move = (s, i = 0) => advance(s, { type: 'move', i })
test('the track runs through 52 unique spaces and enters each home lane', () => {
  assert.equal(new Set(track.map(String)).size, 52)
  for (let p = 0; p < 4; p++) {
    const [x, z] = coords(p, 0, 50),
      [a, b] = coords(p, 0, 51)
    assert.equal(Math.abs(x - a) + Math.abs(z - b), 1)
  }
})
test('base release and third six penalty', () => {
  const start = fresh()
  assert.equal(tick(roll(start, 5)).turn, 1)
  assert.equal(move(start), start)
  let state = roll(start, 6)
  assert.deepEqual(legal(state), [0, 1, 2, 3])
  state = tick(move(state))
  assert.equal(state.turn, 0)
  assert.equal(state.pieces[0][0], 0)
  state = tick(move(roll(state, 6)))
  state = roll(state, 6)
  assert.equal(state.phase, 'skip')
  assert.equal(state.pieces[0][0], 6)
  assert.equal(tick(state).turn, 1)
})
test('captures grant a bonus throw, safe squares prevent captures', () => {
  const s = fresh()
  s.pieces[0][0] = 6
  s.pieces[1][0] = 48
  s.pieces[2][0] = 34
  const safe = tick(move(roll(s, 2)))
  assert.equal(safe.pieces[2][0], 34)
  assert.equal(safe.turn, 1)
  const hit = tick(move(roll(s, 3)))
  assert.equal(hit.turn, 0)
  assert.equal(hit.pieces[1][0], -1)
})
test('the final piece needs an exact roll', () => {
  const s = fresh({ format: 'duel' })
  s.pieces[0] = [56, 56, 56, 54]
  assert.equal(roll(s, 3).phase, 'skip')
  assert.equal(tick(move(roll(s, 2), 3)).phase, 'won')
})
test('optional three-sixes rule and exact finishes preserve bonus turns', () => {
  let s = fresh({ threeSixes: false })
  for (let n = 0; n < 4; n++) {
    const choice = roll(s, 6)
    assert.equal(choice.phase, 'choose')
    s = tick(move(choice))
    assert.equal(s.turn, 0)
  }
  s.pieces[0] = [54, 56, -1, -1]
  const finish = roll(s, 2)
  assert.equal(soleLegalMove(finish), 0)
  const after = tick(move(finish))
  assert.equal(after.turn, 0)
  assert.equal(after.phase, 'roll')
  assert.equal(soleLegalMove(roll(after, 6)), null)
  assert.equal(soleLegalMove(roll(after, 2)), null)
})
test('safe stars can hold two through sixteen pawns inside one tile without intersecting', () => {
  const [x, z] = coords(0, 0, 8)
  for (let n = 2; n <= 16; n++) {
    const rows = fresh().pieces
    for (let j = 0; j < n; j++) {
      const p = Math.floor(j / 4)
      rows[p][j % 4] = (8 - 13 * p + 52) % 52
    }
    const stack = placements(rows).flat().slice(0, n)
    for (const [i, a] of stack.entries()) {
      assert.ok(Math.abs(a.x - x) + 0.457 * a.scale < 0.5)
      assert.ok(Math.abs(a.z - z) + 0.457 * a.scale < 0.5)
      for (const b of stack.slice(i + 1))
        assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 0.457 * (a.scale + b.scale))
    }
  }
})
test('captures of an opposing stack fit the full approach and return into 1.2 seconds', () => {
  for (let face = 1; face <= 6; face++) {
    const s = fresh()
    s.pieces[0][2] = 18 - face
    s.pieces[1] = [5, 5, 5, 5]
    const hit = move(roll(s, face), 2)
    assert.equal(hit.event.hits.length, 4)
    assert.deepEqual(hit.pieces[1], [-1, -1, -1, -1])
    assert.equal(hit.event.impactMs, face * hit.event.hopMs)
    assert.ok(hit.event.returnMs > 0 && hit.event.impactMs + hit.event.returnMs <= hit.event.duration)
    assert.ok(hit.event.duration < 1200)
    assert.equal(tick(hit).turn, 0)
  }
})
test('pawns already on a star keep their clearance while a neighbor joins the stack', () => {
  const order = [14, 9, 2, 7, 11, 5, 0, 15, 4, 1, 13, 8, 3, 12, 6, 10]
  const rows = fresh().pieces
  for (const [n, id] of order.entries()) {
    const previous = placements(rows).flat()
    const p = Math.floor(id / 4)
    rows[p][id % 4] = (8 - 13 * p + 52) % 52
    const next = placements(rows).flat()
    const present = order.slice(0, n)
    for (const u of [0.2, 0.5, 0.8]) {
      const spots = present.map((j) => {
        const a = previous[j],
          b = next[j]
        return {
          x: a.x + (b.x - a.x) * u,
          z: a.z + (b.z - a.z) * u,
          scale: a.scale + (b.scale - a.scale) * u,
        }
      })
      for (const [i, a] of spots.entries())
        for (const b of spots.slice(i + 1))
          assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.457 * (a.scale + b.scale))
    }
  }
})
test('complete bot match reaches a valid victory', () => {
  const rng = random(333)
  let s = fresh()
  for (let i = 0; i < 9000 && s.phase !== 'won'; i++) {
    const task = automatic(s, true)
    assert.ok(task)
    s = advance(s, task[1], () => ({ duration: 200, seed: 0, face: Math.floor(rng() * 6) + 1 }))
    for (const piece of s.pieces.flat()) assert.ok(piece >= -1 && piece <= 56)
  }
  assert.equal(s.phase, 'won')
})
test('physics replays from the same seed and yields all six faces', () => {
  const faces = new Set()
  for (let i = 0; i < 96; i++) {
    const sim = simulate(i % 4, 987 + i)
    if (!sim.settled) continue
    assert.ok(sim.bounces.length)
    faces.add(sim.face)
    if (i < 10) assert.deepEqual(sim.frames, simulate(i % 4, 987 + i).frames)
  }
  assert.equal(faces.size, 6)
})
test('rail impact rebounds onto the playing surface', () => {
  const sim = simulate(1, 784, { power: 1, angle: 0.55 })
  assert.ok(sim.railHits > 0)
  assert.ok(sim.settled)
  assert.equal(sim.escaped, false)
  const [x, , z] = sim.frames.at(-1)
  assert.ok(Math.max(Math.abs(x), Math.abs(z)) < 7)
})
