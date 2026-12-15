import test from 'node:test'
import assert from 'node:assert/strict'
import { clutchRoll, focusTime } from '../src/director.js'
import { fresh } from '../src/rules.js'
import { windup, playback } from '../src/dice.js'
import { roomBounds, roomOrbitDistance } from '../src/room-bounds.js'

test('clutch framing identifies a possible win or a reachable unprotected opponent', () => {
  const s = fresh()
  s.pieces[0] = [56, 56, 56, 49]
  assert.equal(clutchRoll(s), false)
  s.pieces[0][3] = 50
  assert.equal(clutchRoll(s), true)
  s.pieces[0] = [2, -1, -1, -1]
  s.pieces[1][0] = 47 // star at shared index 8
  assert.equal(clutchRoll(s), false)
  s.pieces[1][0] = 46
  assert.equal(clutchRoll(s), true)
})
test('clutch replay runs at half speed inside focus and settles before the common deadline', () => {
  const event = { frames: Array(92), bounces: [24] }
  const focus = windup + 24 / playback
  const a = focusTime(event, focus + 0.05),
    b = focusTime(event, focus + 0.25)
  assert.ok(Math.abs(b.age - a.age - 0.1) < 1e-8)
  assert.ok(b.blur > 0.5)
  const end = windup + 91 / playback
  assert.ok(focusTime(event, end + 0.34).age >= end)
  assert.equal(focusTime(event, end + 0.34).blur < 0.001, true)
})

test('room camera bounds preserve the viewing ray and protect the near plane', () => {
  const origins = [{ x: 0, y: 0, z: 1.734 }, { x: -9, y: 2.5, z: 8 }, { x: 8, y: 1.4, z: -8 }]
  for (const target of origins) {
    for (let yaw = 0; yaw < 2 * Math.PI; yaw += .1) {
      for (const pitch of [.42, .44, .62, .95, 1.22, 1.4]) {
        const ray = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) }
        const n = roomOrbitDistance(target, ray, 42)
        assert.ok(n > 12 && n <= 42)
        assert.ok(Math.abs(target.x + n * ray.x) <= roomBounds.width - 1.24)
        assert.ok(Math.abs(target.z + n * ray.z) <= roomBounds.depth - 1.24)
        assert.ok(target.y + n * ray.y <= roomBounds.ceiling - 1.24)
      }
    }
  }
  assert.equal(roomOrbitDistance(origins[0], { x: 0, y: 0, z: 1 }, 12), 12)
})
