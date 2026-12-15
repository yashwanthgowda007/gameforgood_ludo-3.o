import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, automatic, coords, fresh, legal, placements, rotate, standings } from '../src/rules.js'
import { parseMatchSave } from '../src/match-save.js'

const tick = (s) => advance(s, { type: 'tick' })
const roll = (s, face) => tick(advance(s, { type: 'roll' }, () => ({ face, duration: 100 })))
const move = (s, i) => advance(s, { type: 'move', i })
const save = (state) => parseMatchSave(JSON.stringify({ version: 1, state, count: 1 }))

test('every face from the lane entrance through the last tile, in every corner', () => {
  for (let p = 0; p < 4; p++) {
    for (let step = 50; step <= 55; step++) {
      assert.deepEqual(coords(p, 0, step), rotate([0, 57 - step], p))
      for (let face = 1; face <= 6; face++) {
        const s = fresh()
        s.turn = p
        s.pieces[p] = [56, step, -1, 56]
        const choosing = roll(s, face)
        const expected = step + face <= 56 ? [1] : []
        if (face === 6) expected.push(2)
        assert.deepEqual(legal(choosing), expected)
        assert.equal(move(choosing, 0), choosing)
        if (expected.includes(1)) {
          const landing = move(choosing, 1)
          assert.equal(landing.event.to, step + face)
          assert.equal(landing.pieces[p][1], step + face)
        } else assert.equal(move(choosing, 1), choosing)
      }
    }
  }
  const s = fresh()
  s.pieces[0].fill(56)
  for (const face of [null, 0, 1, 2, 3, 4, 5, 6]) assert.deepEqual(legal({ ...s, face }), [])
})

test('all sixteen finished pawns have distinct, non-overlapping platform slots', () => {
  const pieces = fresh().pieces.map((row) => row.fill(56))
  const spots = placements(pieces).flat()
  for (const [i, a] of spots.entries()) {
    assert.equal(a.base, 0.303)
    for (const b of spots.slice(i + 1))
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.457 * (a.scale + b.scale))
  }
})

test('Classic preserves finish order across saves, skips finishers and places the last seat', () => {
  for (let first = 0; first < 4; first++) {
    let s = fresh()
    s.turn = first
    s.pieces.forEach((row) => row.splice(0, 4, 56, 56, 56, 50))
    const order = []
    for (let n = 0; n < 3; n++) {
      const p = s.turn
      order.push(p)
      const landing = move(roll(s, 6), 3)
      assert.deepEqual(automatic(landing, false), [landing.event.impactMs, { type: 'tick' }])
      s = tick(save(landing).state)
      if (n < 2) {
        assert.equal(s.phase, 'roll')
        assert.equal(s.turn, (p + 1) % 4)
        assert.equal(s.sixes, 0)
        assert.deepEqual(s.finishOrder, order)
        s = save(s).state
        // Rotate all the way around the board, across already placed seats.
        const next = s.turn
        for (let t = 0; t < 3 - n; t++) {
          assert.ok(!order.includes(s.turn))
          s = tick(move(roll(s, 1), 3))
        }
        assert.equal(s.turn, next)
        // Finish on the exact roll for the remaining distance.
        s.pieces.forEach((row, seat) => { if (!order.includes(seat)) row[3] = 50 })
      }
    }
    assert.equal(s.phase, 'won')
    assert.equal(s.turn, first)
    order.push((first + 3) % 4)
    assert.deepEqual(s.finishOrder, order)
    assert.deepEqual(standings(s), order.map((p, i) => ({ p, rank: i + 1 })))
    assert.equal(automatic(s, true), undefined)
    assert.equal(advance(s, { type: 'roll' }), s)
    assert.equal(s.pieces[order[3]][3], 50)
  }
})

test('duels, custom two-seat Classic, Blitz and Team Up end on their winning landing', () => {
  for (const format of ['duel', 'classic', 'blitz', 'blitzDuel', 'teams']) {
    const s = fresh({ format }, format === 'classic' ? [1, 3] : undefined)
    const p = s.turn
    s.pieces[p].fill(56)
    s.pieces[p][0] = 50
    if (format === 'teams') {
      s.pieces[2].fill(56)
      s.finishOrder = [2]
    }
    const landing = move(roll(s, 6), 0)
    const won = tick(landing)
    assert.equal(landing.event.impactMs, landing.event.duration)
    assert.equal(won.phase, 'won')
    assert.equal(automatic(won, true), undefined)
    assert.deepEqual(legal(won), [])
    assert.equal(won.matchStats[p].rolls, 1)
    assert.deepEqual(standings(won).filter((r) => r.rank === 1).map((r) => r.p),
      format === 'teams' ? [0, 2] : [p])
  }
})

test('new matches start with independent standings, statistics and pieces', () => {
  const s = fresh()
  s.pieces[0][0] = 4
  s.pieces[2][0] = 32
  const moved = move(roll(s, 2), 0)
  assert.deepEqual(moved.matchStats[0], { rolls: 1, captures: 1 })
  moved.finishOrder.push(1)
  const next = fresh(moved.rules)
  assert.deepEqual(next.finishOrder, [])
  assert.equal(next.face, null)
  assert.equal(next.sixes, 0)
  assert.equal(next.seq, 0)
  assert.equal(next.event, undefined)
  assert.ok(next.matchStats.every((v) => v.rolls === 0 && v.captures === 0))
  assert.ok(next.pieces.flat().every((step) => step === -1))
})

test('legacy team saves retain a finished partner and inconsistent placements are rejected', () => {
  const s = fresh({ format: 'teams' })
  s.pieces[2].fill(56)
  delete s.finishOrder
  delete s.matchStats
  assert.deepEqual(save(s).state.finishOrder, [2])
  for (const order of [[], [0], [2, 2]]) {
    s.finishOrder = order
    assert.equal(save(s), null)
  }
})
