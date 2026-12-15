import test from 'node:test'
import assert from 'node:assert/strict'
import { cues, emotes, idleAt, idleNames, tension } from '../src/personality.js'
import { fresh, advance } from '../src/rules.js'

test('each idle loop visits all six actions and looks at other seats', () => {
  for (let p = 0; p < 4; p++) {
    const idles = new Set(),
      peers = new Set()
    for (let i = 0; i < 1100; i++) {
      const idle = idleAt(i / 10, p)
      assert.ok(idle.strength >= 0 && idle.strength <= 1)
      if (idle.strength > 0.9) {
        idles.add(idle.name)
        if (idle.name === 'glance') peers.add(idle.glance)
      }
    }
    assert.deepEqual(idles, new Set(idleNames))
    assert.equal(peers.size, 3)
    assert(!peers.has(p))
  }
})
test('last six steps create tension until a piece arrives', () => {
  for (let v = 49; v <= 56; v++) {
    const { pieces } = fresh()
    pieces[2][1] = v
    assert.equal(tension(pieces)[2], v >= 50 && v < 56 ? 1 : -1)
  }
})
test('capture risk respects stars, track wraparound and home entry', () => {
  const { pieces } = fresh()
  pieces[0][0] = 15
  pieces[1][3] = 1
  assert.equal(tension(pieces)[0], 0)
  pieces[0][0] = 20
  assert.equal(tension(pieces)[0], 0)
  pieces[0][0] = 21
  assert.equal(tension(pieces)[0], -1)
  pieces[0][0] = 22
  assert.equal(tension(pieces)[0], -1)
  pieces[0][0] = 2
  pieces[1][3] = 38
  assert.equal(tension(pieces)[0], 0)
  pieces[0][0] = 12
  pieces[1][3] = 49
  assert.equal(tension(pieces)[0], -1)
  pieces[0][0] = 13
  pieces[1][3] = 48
  assert.equal(tension(pieces)[0], -1)
})
test('six, capture, captured stack, and victory dispatch distinct actions', () => {
  const s = fresh()
  s.pieces[0][0] = 14
  s.pieces[1] = [7, 7, 7, 7]
  const rolled = advance(s, { type: 'roll' }, () => ({ face: 6, seed: 0, duration: 1 }))
  const choice = advance(rolled, { type: 'tick' })
  assert.deepEqual(
    cues(choice).map((c) => c[1]),
    ['six', 'surprise', 'surprise', 'surprise'],
  )
  const move = advance(choice, { type: 'move', i: 0 })
  assert.deepEqual(cues(move), [
    [0, 'capture'],
    [1, 'caught'],
  ])
  choice.pieces[0] = [50, 56, 56, 56]
  choice.pieces[1].fill(56)
  choice.pieces[2].fill(56)
  choice.finishOrder = [2, 1]
  const finish = advance(choice, { type: 'move', i: 0 })
  assert.deepEqual(cues(finish), [[0, 'finish']])
  assert.deepEqual(
    cues(advance(finish, { type: 'tick' })).map((c) => c[1]),
    ['applaud', 'applaud', 'victory', 'applaud'],
  )
  assert.equal(new Set(emotes.map((c) => c[2])).size, 6)
})
