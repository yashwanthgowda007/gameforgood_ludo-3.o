import assert from 'node:assert/strict'
import test from 'node:test'
import { activateBoardEvent, activeBoardEvent } from '../src/director-rules.js'
import { advance, fresh, movePlan } from '../src/rules.js'
import { parseMatchSave } from '../src/match-save.js'

const tick = state => advance(state, { type: 'tick' })
const move = state => advance(state, { type: 'move', i: 0 })
function board(red, green) {
  const s = fresh({ director: true }, [0, 1])
  s.pieces[0][0] = red
  s.pieces[1][0] = green
  return s
}
function event(s, type, player, tile) {
  const active = activateBoardEvent(s, {
    event_type: type, target_player: player, target_tile_index: tile, duration_turns: 2,
  })
  assert.ok(active)
  return active
}

test('bounty follows the front pawn and grants a second roll after the usual capture bonus', () => {
  const s = board(23, 3)
  s.boardEvent = event(s, 'BOUNTY_RING', 'Red', 23)
  s.pieces[0][0] = 20
  assert.equal(activeBoardEvent(s).tile, 20)
  s.turn = 1
  s.face = 4
  s.phase = 'choose'
  const hit = move(s)
  assert.equal(hit.event.bounty, true)
  assert.equal(hit.boardEvent, undefined)
  const bonus = tick(hit)
  assert.equal(bonus.turn, 1)
  assert.equal(bonus.directorBonus, 1)
  const extra = tick(move({ ...bonus, phase: 'choose', face: 1 }))
  assert.equal(extra.turn, 1)
  assert.equal(extra.directorBonus, 0)
  assert.equal(tick(move({ ...extra, phase: 'choose', face: 1 })).turn, 0)
})

test('storm moves back three on actual landing and the animation survives a save', () => {
  const s = board(19, 4)
  s.boardEvent = event(s, 'STORM_HAZARD', 'Red', 22)
  s.phase = 'choose'
  s.face = 3
  const pushed = move(s)
  assert.equal(pushed.event.via, 22)
  assert.equal(pushed.pieces[0][0], 19)
  assert.ok(pushed.event.impactMs === 6 * pushed.event.hopMs)
  assert.ok(parseMatchSave(JSON.stringify({ version: 1, count: 2, state: pushed, activeSeats: [0, 1] })))
  assert.equal(tick(pushed).boardEvent.remaining, 1)
  assert.equal(activeBoardEvent(tick({ ...tick(pushed), phase: 'skip' })), null)
})

test('turbo adds three and preserves exact finish entry', () => {
  const s = board(22, 5)
  s.boardEvent = event(s, 'TURBO_BOOST', 'Green', 20)
  s.turn = 1
  s.phase = 'choose'
  s.face = 2
  assert.equal(move(s).pieces[1][0], 10)
  s.pieces[1][0] = 48
  s.boardEvent.tile = 11
  s.face = 2
  assert.equal(move(s).pieces[1][0], 53)
  s.pieces[1][0] = 55
  s.face = 1
  assert.equal(move(s).pieces[1][0], 56)
})

test('shield prevents captures for two rotations and classic ignores active event data', () => {
  const s = board(20, 4)
  s.boardEvent = event(s, 'SAFE_SHIELD', 'Red', 20)
  assert.equal(s.boardEvent.remaining, 4)
  s.turn = 1
  s.phase = 'choose'
  s.face = 3
  assert.deepEqual(movePlan(s, 0).hits, [])
  assert.deepEqual(movePlan({ ...s, rules: { ...s.rules, director: false } }, 0).hits, [[0, 0]])
  const after = tick(move(s))
  assert.equal(after.boardEvent.remaining, 3)
  let current = after
  for (let i = 0; i < 3; i++) current = tick({ ...current, phase: 'skip' })
  assert.equal(activeBoardEvent(current), null)
})
