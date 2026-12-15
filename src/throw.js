import * as T from 'three'
import { makeDie } from './board.js'
import { cyl, group, gold, shadow, ring, ball, light, radial, pi } from './art.js'
import { windup, playback, forecast, launch, sign, size } from './dice.js'
import { colors } from './rules.js'
import { smooth } from './personality.js'

const { sin, cos } = Math
const V = T.Vector3
const baseRotation = new T.Quaternion().setFromEuler(new T.Euler(pi / 2, 0.11, 0.32, 'YXZ'))
function readFrame(replay, u, pos, rotation, temp) {
  const frame = Math.max(0, Math.min(u, replay.frames.length - 1)),
    idx = Math.floor(frame)
  const a = replay.frames[idx],
    b = replay.frames[idx + 1] || a,
    k = frame - idx
  pos.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)
  if (rotation) rotation.fromArray(a, 3).slerp(temp.fromArray(b, 3), k)
}

export function throwView(scene, sound) {
  const die = makeDie(scene),
    shade = shadow(scene, 0, 0.08, 0, 2.6)
  const tray = group(scene)
  const tint = light(colors[0]),
    ivory = light(0xfffadd)
  cyl(tray, 0x542a34, 0, -0.34, 0, 1.02, 0.54, 1.04)
  cyl(tray, gold, 0, -0.089, 0, 1.09, 0.123)
  cyl(tray, 0x382137, 0, -0.02, 0, 0.97, 0.052)
  ring(tray, tint, 0, 0.019, 0, 1.009, 0.044)
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map: radial,
      blending: T.AdditiveBlending,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  )
  scene.add(glow)
  const dots = Array.from({ length: 21 }, (_, i) =>
    ball(scene, i % 3 === 0 ? ivory : tint, 0, 0, 0, 0.083),
  )
  const streak = Array.from({ length: 12 }, (_, i) => {
    const m = new T.Sprite(glow.material.clone())
    m.material.opacity = 0.43 * (1 - i / 12)
    m.scale.setScalar(1.74 - i * 0.112)
    scene.add(m)
    return m
  })
  const meter = group(scene)
  const border = light(0x553026)
  const markers = []
  const ticks = Array.from({ length: 19 }, (_, i) => {
    const a = (i * pi * 1.34) / 18 - pi * 0.17
    const m = ball(meter, ivory, -1.18 * cos(a), 1.18 * sin(a), 0, 0.07)
    const backing = ball(meter, border, m.position.x, m.position.y, -0.045, 0.108)
    backing.castShadow = false
    markers.push(backing)
    m.castShadow = false
    return m
  })
  for (const m of dots) m.castShadow = false
  const socket = new V(),
    rest = new V(),
    origin = new V(),
    hand = new V(),
    at = new V()
  const rot = new T.Quaternion(),
    q = new T.Quaternion(),
    pickupRotation = new T.Quaternion(),
    pickupPosition = new V(),
    shake = new T.Euler()
  let replay = null,
    throwSeq = null,
    replayAge = -Infinity,
    aim = null,
    pickupFrom = null,
    heldOrigin = null,
    returnFrom = null,
    returnAt = 0,
    skin='ivory',
    lastBounce = -1,
    heldSince = 0,
    carry = 0,
    launchSound = false,
    shakes = 0
  const currentPose = () => [...die.position.toArray(), ...die.quaternion.toArray()]
  function liftFrom(frame, dest, u) {
    const progress = smooth(u)
    dest.lerpVectors(pickupPosition.fromArray(frame), dest, progress)
    dest.y += 0.65 * sin(pi * progress)
    die.position.copy(dest)
    die.quaternion.slerp(pickupRotation.fromArray(frame, 3), 1 - progress)
  }
  function setAim(input, t) {
    if (!aim && input) {
      heldSince = t
      heldOrigin = currentPose()
      returnFrom = null
      shakes = 0
    } else if (aim && !input) {
      returnFrom = currentPose()
      returnAt = t
    }
    aim = input
  }
  function begin(s, newMatch = false) {
    if (!newMatch && s.phase === 'throw' && throwSeq === s.seq) return
    throwSeq = s.phase === 'throw' ? s.seq : null
    replayAge = -Infinity
    pickupFrom = !newMatch && (aim || returnFrom) ? currentPose() : s.lastDie
    heldOrigin = returnFrom = null
    if (s.phase === 'throw') {
      replay = s.event
      carry = !newMatch && aim ? Math.min(0.25, performance.now() / 1000 - heldSince) : 0
      launchSound = false
      lastBounce = -1
      shakes = 0
    } else {
      replay = null
      carry = heldSince = shakes = 0
      lastBounce = -1
      launchSound = false
    }
    aim = null
    tint.color.set(skin==='ivory'?colors[s.turn]:die.userData.trail).lerp(new T.Color(colors[s.turn]),skin==='ivory'?0:.27)
    glow.material.color.copy(tint.color)
    for (const m of streak) m.material.color.copy(tint.color)
  }
  function setSkin(id){
    skin=id
    die.userData.setSkin(id)
  }
  const pose = { age: 0, wind: 0, release: hand, watch: null, backswing: 0 }
  function draw(s, t, age, thin, camera) {
    const [sx, sz] = sign[s.turn]
    const ready = s.phase === 'roll',
      throwing = s.phase === 'throw'
    if (throwing) {
      replayAge = Math.max(replayAge, age)
      age = replayAge
    }
    pose.age = age
    const airborne = throwing && age >= windup
    const settled = s.lastDie ?? s.event?.settled
    const held = ready && !!aim
    const showing = !throwing && !held && Boolean(settled)
    tray.visible = !settled && (ready || (throwing && !airborne))
    die.visible = ready || throwing || showing
    shade.visible = airborne || showing
    glow.visible = die.visible
    const u = airborne ? Math.min(replay.frames.length - 1, (age - windup) * playback) : 0
    const elapsed = held ? t - heldSince : Math.max(0, age) + (throwing ? carry : 0)
    const lift = held || throwing ? smooth((elapsed - 0.065) / 0.23) : 0
    const back = throwing ? smooth((age - 0.385) / 0.159) * (1 - smooth((age - 0.544) / 0.116)) : 0
    const follow = throwing ? smooth((age - 0.544) / 0.116) : 0
    const wind =
      held || throwing
        ? smooth(elapsed / 0.114) * (1 - smooth((age - windup) / 0.32) * (throwing ? 1 : 0))
        : 0
    pose.wind = wind
    pose.backswing = back
    pose.watch = throwing && u < replay.frames.length - 1 ? die.position : null
    socket.set(sx * (thin ? 7.35 : 9.049), 0, sz * (thin ? 9.049 : 6.68))
    tray.position.copy(socket)
    const shrink = throwing ? smooth((age - 0.254) / 0.26) : 0
    tray.scale.setScalar(1 - shrink)
    rest.copy(socket)
    rest.y = 0.035 + size / 2
    die.scale.setScalar(1)
    if (throwing || (ready && !showing)) {
      if (throwing) origin.fromArray(replay.frames[0])
      else origin.fromArray(launch(s.turn, aim).position)
      const rattle = lift * (1 - smooth((throwing ? age : 0) / 0.54)) * (held ? 0.71 : 1)
      const phase = held || carry > 0 ? t : age
      const beat = sin(phase * 38)
      const dx = thin ? -0.174 : -0.724,
        dz = thin ? 0.05 : -0.42
      at.copy(rest)
      at.x += sx * (lift * dx + back * 0.322 + beat * 0.106 * rattle)
      at.z += sz * (lift * dz + back * 0.78 + cos(phase * 38) * 0.13 * rattle)
      at.y += lift * 1.36 + 0.112 * beat * rattle + back * 0.32
      // Follow through into the first physics sample at the release velocity.
      if (throwing && follow) {
        const first = replay.frames[0],
          next = replay.frames[1]
        for (let j = 0; j < 3; j++)
          origin.setComponent(
            j,
            first[j] + (next[j] - first[j]) * playback * Math.min(0.027, age - windup),
          )
        at.lerp(origin, follow)
      }
      if (!airborne) {
        die.position.copy(at)
        shake.set(beat * 0.29 * rattle, cos(phase * 32) * 0.264 * rattle, beat * 0.185 * rattle)
        die.quaternion.copy(baseRotation).multiply(rot.setFromEuler(shake))
        if (throwing) die.quaternion.slerp(q.fromArray(replay.frames[0], 3), smooth((age - 0.36) / 0.3))
        if (held && heldOrigin && elapsed < 0.32) liftFrom(heldOrigin, at, elapsed / 0.32)
        if (throwing && pickupFrom && age < 0.32) liftFrom(pickupFrom, at, age / 0.32)
        if ((held || throwing) && elapsed > 0.12 + shakes * 0.158 && elapsed < 0.49) {
          sound('shake')
          shakes++
        }
      }
      hand.copy(at)
    }
    if (airborne || showing) {
      if (showing) {
        die.position.fromArray(settled)
        die.quaternion.fromArray(settled, 3)
      } else {
        readFrame(replay, u, die.position, die.quaternion, q)
        if (!launchSound) {
          if (u < 20) sound('release')
          launchSound = true
        }
        const bounce = replay.bounces.findLast((b) => b <= u)
        if (bounce !== undefined && bounce > lastBounce) {
          const frame = replay.frames[Math.min(replay.frames.length - 1, Math.floor(bounce))]
          const next = replay.frames[Math.min(replay.frames.length - 1, Math.floor(bounce) + 1)]
          const speed = Math.hypot(next[0] - frame[0], next[1] - frame[1], next[2] - frame[2]) * playback
          if (u - bounce < 9) sound('bounce', speed)
          lastBounce = bounce
        }
      }
      shade.position.set(die.position.x, 0.081, die.position.z)
      shade.scale.setScalar(2.8 * die.scale.x)
    }
    if (ready && returnFrom) {
      const u = (t - returnAt) / 0.24
      if (u < 1) {
        liftFrom(returnFrom, die.position, u)
        hand.copy(die.position)
        pose.wind = 1 - smooth(u)
      } else returnFrom = null
    }
    glow.position.copy(die.position)
    glow.scale.setScalar((airborne ? 3.46 : 2.83 + 0.11 * sin(t * 5)) * die.scale.x)
    streak.forEach((m, i) => {
      m.visible = airborne && u > i && u < replay.frames.length - 4
      if (m.visible) {
        readFrame(replay, u - (i + 1) * 0.86, m.position)
        m.material.opacity = 0.45 * (1 - i / 12) * Math.min(1, m.position.distanceTo(die.position))
      }
    })
    meter.visible = !!held
    const path = held ? forecast(s.turn, aim) : null
    if (held) {
      meter.position.copy(hand)
      meter.quaternion.copy(camera.quaternion)
      ticks.forEach((m, i) => {
        m.material = i <= aim.power * 18 ? tint : ivory
        m.scale.setScalar(i <= aim.power * 18 ? 0.094 : 0.051)
        markers[i].scale.setScalar(i <= aim.power * 18 ? 0.113 : 0.074)
      })
    }
    dots.forEach((m, i) => {
      m.visible = held && i > 0 && i < path.length
      if (!m.visible) return
      m.position.fromArray(path[i])
      m.position.lerp(hand, Math.max(0, 1 - i / 4))
      m.scale.setScalar(0.085 + 0.047 * Math.max(0, cos(i * 0.76 - t * 8)))
    })
    return pose
  }
  return { draw, begin, setAim, setSkin, die }
}
