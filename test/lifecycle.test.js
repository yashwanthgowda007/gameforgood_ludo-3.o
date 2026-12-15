import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, fresh } from '../src/rules.js'
import { parseMatchSave } from '../src/match-save.js'
import { beginMatch, recordMatch, snapshot } from '../src/collection.js'

test('the final pawn lands before victory and the winning match accepts no more moves', () => {
  const s = fresh({ format: 'duel' })
  s.pieces[0] = [56, 56, 56, 55]
  s.phase = 'choose'
  s.face = 1
  const moving = advance(s, { type: 'move', i: 3 })
  assert.equal(moving.phase, 'moving')
  assert.equal(moving.event.to, 56)
  const victory = advance(moving, { type: 'tick' })
  assert.equal(victory.phase, 'won')
  assert.equal(victory.event, null)
  assert.equal(advance(victory, { type: 'roll' }), victory)
  assert.equal(advance(victory, { type: 'tick' }), victory)
})

test('saved animation data is checked before the renderer reads it', () => {
  const state = fresh()
  const save = { version: 1, count: 1, state }
  assert.ok(parseMatchSave(JSON.stringify(save)))
  state.phase = 'throw'
  state.face = 6
  state.event = { p: 0, duration: 3, frames: [], bounces: [] }
  assert.equal(parseMatchSave(JSON.stringify(save)), null)
  state.phase = 'choose'
  state.face = 1
  assert.equal(parseMatchSave(JSON.stringify(save)), null)
  state.face = 6
  assert.ok(parseMatchSave(JSON.stringify(save)))
  const settled = [2, 0.724, 3, 0, 0, 0, 1]
  state.event = { p: 0, settled }
  assert.deepEqual(parseMatchSave(JSON.stringify(save)).state.lastDie, settled)
  state.lastDie = [2, 0.724, 3, 0, 0, 0, 0]
  assert.equal(parseMatchSave(JSON.stringify(save)), null)
})

test('switching between matches preserves award deduplication', () => {
  const data = new Map()
  globalThis.localStorage = {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
  }
  const won = { ...fresh(), phase: 'won', seq: 12 }
  beginMatch('offline')
  assert.equal(recordMatch(won, [0], true, 'offline').stars, 2)
  beginMatch('online')
  assert.equal(recordMatch(won, [0], true, 'online').stars, 2)
  beginMatch('offline')
  assert.equal(recordMatch(won, [0], true, 'offline'), undefined)
  assert.equal(snapshot().games, 2)
})
