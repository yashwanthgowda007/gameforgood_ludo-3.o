import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, automatic, fresh, joinOrder, botMove } from '../src/rules.js'
import { tension, cues } from '../src/personality.js'
import { random } from '../src/dice.js'
import { rankings } from '../ranking.js'

const tick = (s) => advance(s, { type: 'tick' })
function move(s, i, face) {
  const choosing = tick(advance(s, { type: 'roll' }, () => ({ face, duration: 1 })))
  return tick(advance(choosing, { type: 'move', i }))
}
test('diagonal partners share squares and both must finish to win', () => {
  const s = fresh({ format: 'teams' })
  assert.deepEqual(joinOrder('teams').slice(0, 2), [0, 2])
  s.pieces[0][0] = 4
  s.pieces[2][0] = 32
  assert.equal(tension(s.pieces, s.rules)[2], -1)
  const shared = move(s, 0, 2)
  assert.equal(shared.pieces[2][0], 32)
  assert.equal(shared.turn, 1)
  s.pieces[0] = [56, 56, 56, 54]
  const finished = move(s, 3, 2)
  assert.equal(finished.phase, 'roll')
  assert.equal(finished.turn, 1)
  finished.turn = 2
  finished.pieces[2] = [56, 56, 56, 55]
  const end = move(finished, 3, 1)
  assert.equal(end.phase, 'won')
  assert.deepEqual(
    cues(end).map((v) => v[1]),
    ['victory', 'applaud', 'victory', 'applaud'],
  )
})
test('custom capture rule preserves captures and passes control', () => {
  const s = fresh({ format: 'duel', captureBonus: false })
  s.pieces[0][0] = 4
  s.pieces[2][0] = 32
  const next = move(s, 0, 2)
  assert.equal(next.pieces[2][0], -1)
  assert.equal(next.turn, 2)
})
test('expert avoids exposing a pawn when a safe alternative exists', () => {
  const s = fresh({ difficulty: 'expert' })
  s.pieces[0] = [5, 6, -1, -1]
  s.pieces[1][0] = 44
  s.face = 2
  assert.equal(botMove(s), 1)
})
for (const format of ['duel', 'blitz', 'teams']) {
  test(format + ' plays a full bot match and skips inactive seats', () => {
    let s = fresh({ format, difficulty: 'expert' })
    if (format === 'blitz') assert.deepEqual(s.pieces[0], [0, -1])
    const rng = random(928)
    for (let n = 0; n < 10000 && s.phase !== 'won'; n++) {
      assert.ok(s.pieces[s.turn].some((v) => v < 56) || s.phase === 'moving')
      const [delay, action] = automatic(s, true)
      assert.ok(delay > 0)
      s = advance(s, action, () => ({ face: 1 + Math.floor(rng() * 6), duration: 200 }))
    }
    assert.equal(s.phase, 'won')
    assert.ok(s.pieces[s.turn].every((v) => v === 56))
    if (format === 'teams') assert.ok(s.pieces[(s.turn + 2) % 4].every((v) => v === 56))
  })
}
test('rating updates track streaks and independent monthly standings', () => {
  const db = rankings(':memory:')
  const players = [{ profile: 'a', name: 'A' }, null, { profile: 'b', name: 'B' }]
  db.finish(players, 0, '2026-11')
  db.finish(players, 0, '2026-11')
  const board = db.board('a', '2026-11')
  assert.equal(board.me.streak, 2)
  assert.ok(board.me.rating > 1000)
  assert.equal(board.leaders[0].name, 'A')
  db.finish(players, 2, '2026-11')
  assert.equal(db.stats('a', '2026-11').streak, 0)
  assert.equal(db.board('a', '2026-12').leaders.length, 0)
})
