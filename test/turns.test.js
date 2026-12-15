import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, automatic, botMove, canPlay, coords, decisionAction, fresh, index, legal, placements, safe } from '../src/rules.js'
import { random } from '../src/dice.js'
import { parseMatchSave } from '../src/match-save.js'

const tick = (s) => advance(s, { type: 'tick' })
const roll = (s, face) => advance(s, { type: 'roll' }, () => ({ face, duration: 1500 }))
const move = (s, i) => advance(s, { type: 'move', i })

test('only one roll and one legal selection commit in a turn', () => {
  const s = fresh()
  const flight = roll(s, 6)
  const choosing = tick(flight)
  const hopping = move(choosing, 2)
  for (const locked of [flight, hopping]) {
    assert.equal(roll(locked, 6), locked)
    for (const i of [0, 1, 2, 3]) assert.equal(move(locked, i), locked)
  }
  assert.equal(roll(choosing, 6), choosing)
  for (const i of [-1, 0.5, '2', 4, null]) assert.equal(move(choosing, i), choosing)
  assert.equal(tick(choosing), choosing)
  assert.deepEqual(hopping.pieces[0], [-1, -1, 0, -1])
  assert.equal(hopping.matchStats[0].rolls, 1)
  const bonus = tick(hopping)
  assert.equal(tick(bonus), bonus)
  assert.equal(move(bonus, 0), bonus)
})

test('a blocked roll displays a skip for one second and passes, including a blocked six', () => {
  for (const format of ['classic', 'blitz', 'teams']) {
    for (const face of [2, 6]) {
      const s = fresh({ format })
      s.pieces[0].fill(55)
      const skip = tick(roll(s, face))
      assert.equal(skip.phase, 'skip')
      for (const isBot of [true, false]) assert.deepEqual(automatic(skip, isBot), [1000, { type: 'tick' }])
      assert.equal(canPlay(skip, { type: 'move', i: 0 }), false)
      const next = tick(skip)
      assert.equal(next.turn, 1)
      assert.equal(next.phase, 'roll')
      assert.equal(next.sixes, 0)
    }
  }
})

test('a third six forfeits before selection and clears the streak with the house rule enabled', () => {
  for (const enabled of [true, false]) {
    let s = fresh({ threeSixes: enabled })
    for (let i = 0; i < 2; i++) s = tick(move(tick(roll(s, 6)), i))
    const before = structuredClone(s.pieces)
    const third = tick(roll(s, 6))
    assert.equal(third.phase, enabled ? 'skip' : 'choose')
    if (enabled) {
      assert.deepEqual(legal(third), [])
      assert.equal(move(third, 2), third)
      const next = tick(third)
      assert.deepEqual(next.pieces, before)
      assert.equal(next.turn, 1)
      assert.equal(next.sixes, 0)
    } else assert.equal(tick(move(third, 2)).turn, 0)
  }
})

test('captures and protected stacks on the whole track from every seat', () => {
  assert.deepEqual(Array.from({ length: 52 }, (_, i) => i).filter(safe), [0, 8, 13, 21, 26, 34, 39, 47])
  for (const format of ['classic', 'teams']) {
    for (let p = 0; p < 4; p++) {
      for (let to = 0; to <= 50; to++) {
        const s = fresh({ format })
        s.turn = p
        const square = index(p, to)
        const protectedTile = safe(square)
        const expectedHits = []
        for (let q = 0; q < 4; q++) {
          const step = (square - index(q, 0) + 52) % 52
          if (step > 50) continue
          s.pieces[q][1] = s.pieces[q][2] = step
          if (!protectedTile && q !== p && (format === 'classic' || p % 2 !== q % 2))
            expectedHits.push([q, 1], [q, 2])
        }
        s.pieces[p][0] = to - 1
        const moving = move(tick(roll(s, to === 0 ? 6 : 1)), 0)
        assert.deepEqual(moving.event.hits, expectedHits)
        const spots = placements(moving.pieces)
        for (const [q, row] of moving.pieces.entries()) {
          for (const [i, step] of row.entries()) {
            if (p === q && i === 0) continue
            const captured = expectedHits.some(([seat, pawn]) => q === seat && i === pawn)
            assert.equal(step, captured ? -1 : s.pieces[q][i])
            if (captured) {
              const spot = spots[q][i]
              assert.deepEqual([spot.x, spot.z], coords(q, i, -1))
              assert.equal(spots[q].filter((v) => v.x === spot.x && v.z === spot.z).length, 1)
            }
          }
        }
        assert.equal(tick(moving).turn, expectedHits.length || to === 0 ? p : (p + 1) % 4)
      }
    }
  }
})

test('failed and invalid bot choices fall back to the first legal pawn', (t) => {
  const s = fresh()
  s.pieces[0] = [56, 13, -1, 21]
  s.phase = 'choose'
  s.face = 3
  const rng = t.mock.method(Math, 'random', () => { throw new Error('strategy failed') })
  for (const difficulty of ['normal', 'easy']) assert.equal(botMove(s, difficulty), 1)
  rng.mock.mockImplementation(() => NaN)
  assert.deepEqual(decisionAction(s, 'easy'), { type: 'move', i: 1 })
  assert.equal(move(s, botMove(s, 'easy')).phase, 'moving')
  s.pieces[0].fill(55)
  assert.equal(botMove(s), null)
  assert.equal(advance(s, automatic(s, true)[1]).phase, 'skip')
  s.pieces[0].fill(56)
  s.phase = 'roll'
  assert.equal(canPlay(s, { type: 'roll' }), false)
  const next = advance(s, automatic(s, true)[1])
  assert.equal(next.turn, 1)
  assert.deepEqual(next.finishOrder, [0])
  assert.equal(next.matchStats[0].rolls, 0)
})

test('resumed moves respect star and teammate protection', () => {
  const s = fresh({ format: 'teams' })
  const restore = (state) => parseMatchSave(JSON.stringify({ version: 1, count: 1, state }))
  s.pieces[0][0] = 7
  const onStar = move(tick(roll(s, 1)), 0)
  assert.ok(restore(onStar))
  onStar.event.hits = [[1, 0]]
  assert.equal(restore(onStar), null)
  const offStar = move(tick(roll(s, 2)), 0)
  offStar.event.hits = [[2, 0]]
  assert.equal(restore(offStar), null)
})

test('all bot difficulties finish every format through legal actions', () => {
  for (const difficulty of ['easy', 'normal', 'expert']) {
    for (const format of ['duel', 'classic', 'teams', 'blitz', 'blitzDuel']) {
      const rng = random(132)
      let s = fresh({ difficulty, format })
      for (let n = 0; n < 15000 && s.phase !== 'won'; n++) {
        const [delay, action] = automatic(s, true)
        assert.ok(delay > 0)
        if (action.type !== 'tick') assert.ok(canPlay(s, action))
        const next = advance(s, action, () => ({ face: 1 + Math.floor(rng() * 6), duration: 1 }))
        assert.equal(next.seq, s.seq + 1)
        s = next
      }
      assert.equal(s.phase, 'won', format + ' / ' + difficulty)
      assert.equal(automatic(s, true), undefined)
    }
  }
})
