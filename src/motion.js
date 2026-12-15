import * as T from 'three'
import { group, ball, pi } from './art.js'
import { idleAt, keys, smooth } from './personality.js'
import { rail, railHeight } from './dice.js'
const V = T.Vector3
const up = new V(0, 1, 0)
const { sin, cos, abs } = Math
const clamp = T.MathUtils.clamp
const duration = {
  miss: 1.15,
  surprise: 0.91,
  six: 1.57,
  capture: 1.94,
  caught: 2.17,
  finish: 1.68,
  victory: 5,
  applaud: 4.7,
}
const laughTypes = ['laugh', 'capture', 'victory']
const happyTypes = ['six', 'finish', 'applaud', 'clap', ...laughTypes]

// Solve the elbow on a plane defined by shoulder, wrist and an outward bend pole.
// The short sleeves overlap at the joint even when a paw reaches over a rail.
export function makeArm(torso, d, shirt, paws) {
  const shoulder = new V(d * 0.84, 1.61, 0.11)
  const sleeve = ball(torso, shirt, 0, 0, 0, 0.368, 1, 0.377)
  const forearm = ball(torso, shirt, 0, 0, 0, 0.302, 1, 0.313)
  const hand = group(torso)
  ball(hand, paws, 0, 0, 0, 0.362, 0.339, 0.341)
  const fingers = [-1, 0, 1].map((i) => {
    const joint = group(hand, i * 0.177, 0.022, 0.187)
    ball(joint, paws, 0, 0, 0.133, 0.113, 0.138, 0.172)
    return joint
  })
  const axis = new V(),
    pole = new V(),
    elbow = new V(),
    dir = new V()
  function span(m, a, b) {
    m.position.lerpVectors(a, b, 0.5)
    dir.subVectors(b, a)
    m.scale.y = 0.5 * dir.length() + 0.209
    m.quaternion.setFromUnitVectors(up, dir.normalize())
  }
  function reach(to, drop) {
    shoulder.y = 1.61 - drop
    axis.subVectors(to, shoulder)
    const length = axis.length()
    axis.normalize()
    pole.set(d * 0.67, -1, -0.41)
    pole.addScaledVector(axis, -pole.dot(axis)).normalize()
    const bend = Math.sqrt(Math.max(0.009, 0.715 ** 2 - (length / 2) ** 2))
    elbow.lerpVectors(shoulder, to, 0.5).addScaledVector(pole, bend)
    span(sleeve, shoulder, elbow)
    span(forearm, elbow, to)
    hand.position.copy(to)
  }
  return { reach, hand, fingers, sleeve, forearm }
}

export function animateRig(rig) {
  const {
    p,
    sx,
    sz,
    root,
    body,
    torso,
    arms,
    feet,
    head,
    eyes,
    brows,
    ears,
    eyelids,
    smile,
    frown,
    gasp,
    tongue,
    drop,
  } = rig
  const primary = sx > 0 ? 0 : 1

  const anchor = group(head, 0, p === 3 ? 3.72 : p === 0 ? 2.79 : 2.39, 0)
  const aim = new V(),
    goal = new V(),
    tmp = new V(),
    railPoint = new V()
  const restAngles = ears.map((e) => e.rotation.z)
  let last = 0,
    focus = 0,
    lean = 0,
    yaw = 0,
    pitch = 0,
    tilt = 0
  let current = null,
    queued = null
  function react(type, start) {
    if (!type) {
      current = queued = null
      last = start
      focus = lean = yaw = pitch = tilt = 0
      return
    }
    const cue = { type, start, length: duration[type] ?? 2.15 }
    // A short ambient reaction should never cut off a player's chosen emote.
    if (
      current &&
      !duration[current.type] &&
      start < current.start + current.length &&
      duration[type] &&
      !['victory', 'applaud'].includes(type)
    ) {
      if (!['miss', 'surprise'].includes(type)) {
        cue.start = current.start + current.length - 0.095
        queued = cue
      }
      return
    }
    // Keep the previous gesture alive while a moving piece is still in flight.
    if (start > last + 0.08 && current && !['victory', 'applaud'].includes(type)) queued = cue
    else {
      current = cue
      queued = null
    }
  }
  function update(t, { active, wind, release, backswing, watch, danger, neighbors, thin }) {
    const dt = Math.max(0, Math.min(0.1, t - last))
    last = t
    if (queued && t >= queued.start) {
      current = queued
      queued = null
    }
    if (current && t >= current.start + current.length) current = null
    const a = current ? t - current.start : -1
    const type = a >= 0 && a < current?.length ? current.type : ''
    const w = type ? smooth(a / 0.19) * smooth((current.length - a) / 0.32) : 0
    const win = type === 'victory',
      caught = type === 'caught',
      miss = type === 'miss'
    const happy = happyTypes.includes(type),
      laugh = laughTypes.includes(type)
    const shock = type === 'mind' || type === 'surprise'
    const clap = type === 'clap' || type === 'applaud' || (win && p === 1)
    const pump = type === 'six' || type === 'finish'
    const sweat = type === 'sweat',
      taunt = type === 'taunt',
      wave = type === 'wave'
    const cycle = sin(t * (2.24 + 0.1 * p) + p * 2),
      sway = sin(t * 1.63 + p * 3)
    const idle = idleAt(t, p)
    focus = T.MathUtils.damp(focus, danger ? 1 : 0, 6, dt)
    const tension = focus * (1 - w) * (1 - wind)
    const amount = idle.strength * (1 - w) * (1 - wind) * (1 - focus) * (1 - 0.81 * lean)
    const weight = (name) => (idle.name === name ? amount : 0)
    const shift =
      weight('shift') *
      keys(idle.u, [
        [0, -0.5],
        [0.35, 1],
        [0.74, -1],
        [1, 0],
      ])
    const tap = weight('tap') * Math.max(0, sin(t * (11 + p)))
    const drum = weight('drum'),
      reach = weight('rest') + drum + tension
    const fold = weight('fold'),
      glance = weight('glance')
    const attend = watch ? 1 : danger ? 0.84 : glance * 0.79
    const target = watch || danger || neighbors[idle.glance].root.position
    // Constrained look-at, in the avatar's local coordinate system.
    aim.copy(target)
    if (!watch && !danger) aim.y += 3
    root.worldToLocal(aim)
    aim.sub(torso.position)
    aim.y -= 3
    const heading =
      thin && sz > 0 ? Math.atan2(aim.x, Math.max(2, Math.abs(aim.z) * 0.64)) : Math.atan2(aim.x, aim.z)
    const yawTarget = clamp(heading, -1.27, 1.27)
    const pitchTarget = clamp(-Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), -0.41, 0.49)
    const tracking = attend * (1 - w)
    yaw = T.MathUtils.damp(yaw, (yawTarget + 0.29 * sx) * tracking, 8, dt)
    pitch = T.MathUtils.damp(pitch, (pitchTarget + 0.57) * tracking, 8, dt)
    lean = T.MathUtils.damp(lean, watch ? (active ? 0.6 : 1) : 0, 7, dt)
    tilt = T.MathUtils.damp(tilt, reach, 10, dt)
    const bounce = Math.abs(sin(a * (p === 3 ? 9.1 : 6.4)))
    const hop = win
      ? [0.71, 0.49, 0.43, 1.05][p] * bounce
      : pump
        ? 0.41 * Math.max(0, sin(a * 7))
        : laugh
          ? 0.122 * bounce
          : 0
    const shrug = type === 'capture' ? 0.18 * (1 + sin(a * 11)) : 0
    const slump = (caught ? 0.42 : miss ? 0.21 : 0) * w
    const shake = caught ? sin(a * 16) * 0.3 * w : 0
    const spin = win && p === 0 ? pi * 2 * smooth((a - 0.5) / 0.83) : 0
    const boardLean =
      lean * 0.29 * (1 - w) + tilt * 0.58 + wind * (thin ? 0.4 : -0.19) - backswing * 0.31
    body.position.y = w * hop
    body.rotation.y = spin
    torso.position.set(
      0.079 * sway + 0.24 * shift - (thin ? -sx * wind * 0.4 : sx * boardLean),
      0.038 * cycle + w * shrug - slump * 0.51,
      thin ? -sz * boardLean * 1.07 : 0,
    )
    torso.rotation.set(
      0.05 * cycle + slump * 0.64 + (thin ? -sz * boardLean * 0.165 : 0),
      -0.29 * sx + yaw * 0.28 + backswing * 0.36 * sx + (taunt ? 0.265 * w * sin(a * 9) : 0),
      -0.063 * sway -
        0.088 * shift +
        (thin ? 0 : sx * boardLean * 0.11) +
        (win ? 0.14 * sin(a * 8) * w : 0),
      'YXZ',
    )
    torso.scale.y = 1 + 0.018 * cycle
    head.rotation.set(
      -0.644 +
        0.036 * cycle +
        pitch * (thin ? 0.48 : 0.65) +
        slump * 0.76 +
        wind * 0.15 +
        w * (laugh ? -0.136 + 0.12 * sin(a * 19) : clap ? 0.074 * sin(a * 16) : shock ? -0.19 : 0),
      yaw * 0.72 + shake + (sweat ? -0.23 * sx * w : 0),
      0.053 * sin(t * 1.71 + p) +
        (active ? 0.061 * sx : 0) +
        wind * 0.15 * sx +
        w * (wave ? 0.23 * sx : taunt ? 0.32 * sin(a * 8) : sweat ? 0.14 : 0),
      'YXZ',
    )
    head.position.y = 3 + 0.038 * cycle - 0.11 * tension
    const expressive = w > 0.24
    const sad = (miss || caught) && expressive
    smile.visible = !sad && !(shock && expressive)
    frown.visible = sad
    gasp.visible = shock && expressive
    gasp.scale.y = 0.151 + 0.118 * w
    tongue.visible =
      smile.visible &&
      ((active && !watch && tension < 0.3) || (expressive && (happy || taunt || wave || sweat)))
    tongue.scale.y = taunt ? 0.24 : laugh ? 0.164 + 0.045 * sin(a * 19) : 0.128
    drop.visible = sweat && expressive
    drop.position.y = 0.88 - 0.97 * ((a * 1.35) % 1)
    for (let j = 0; j < 2; j++) {
      const d = j ? 1 : -1,
        lead = j === primary
      const closed = expressive && (happy || sweat || caught || (taunt && lead))
      const blink = clamp(abs(((t + p * 1.46) % 4.3) - 1) * 13, 0.046, 1)
      eyes[j].scale.y = blink * (1 + (shock ? 0.39 * w : 0) - 0.29 * tension)
      eyes[j].position.x = d * 0.754 + yaw * 0.091
      eyes[j].position.y = 0.045 - pitch * 0.099
      eyes[j].visible = !closed
      eyelids[j].visible = closed
      eyelids[j].rotation.z = caught ? pi : 0
      brows[j].rotation.z =
        d * (sad ? -0.51 : 0.055 + cycle * 0.088 + 0.52 * tension + (taunt && lead ? 0.49 * w : 0))
      brows[j].position.y = (p === 1 ? 0.726 : 0.514) + (shock ? 0.138 * w : 0) - 0.082 * tension
      ears[j].rotation.x = 0.12 * sin(t * 3.3 + j) + (happy ? 0.28 * w * sin(a * 17) : 0) + slump * 1.4
      ears[j].rotation.z = restAngles[j] - d * (slump + 0.055 * cycle)
      const footTap = lead ? tap : 0
      feet[j].position.y = 0.351 + 0.17 * footTap
      feet[j].rotation.x = -0.443 * footTap
      feet[j].rotation.z = 0.08 * shift

      const arm = arms[j]
      goal.set(d * (1.16 + 0.061 * cycle), 0.934 + 0.067 * sway, 0.49 + 0.04 * cycle)
      goal.lerp(tmp.set(-d * 0.39, 1.24 + d * 0.216, 1.117), fold)
      let contact = lead ? reach : 0
      if (thin) contact = reach
      if (contact > 0) {
        const edge = rail + 0.288
        railPoint.set(
          thin ? root.position.x + d * 1.284 : sx * edge,
          railHeight + 0.248 + (lead ? 0.068 * drum * sin(t * 12) : 0),
          thin ? sz * edge : root.position.z + 0.469,
        )
        torso.worldToLocal(railPoint)
        goal.lerp(railPoint, contact)
      }
      // Keyed gesture targets are in chest space. Only the throw takes the lead paw away.
      if (w > 0) {
        tmp.set(d * 1.23, 0.91, 0.48)
        if (wave && lead) tmp.set(d * (2.02 + 0.304 * sin(a * 15)), 3.25 + 0.23 * cos(a * 15), 0.18)
        if (taunt)
          tmp.set(d * (lead ? 1.52 : 0.94), lead ? 1.72 + 0.19 * sin(a * 16) : 1.1, lead ? 1.18 : 0.77)
        if (type === 'laugh') tmp.set(d * 0.465, 1.18 + 0.12 * sin(a * 19), 1.11)
        if (clap)
          tmp.set(d * (0.338 + 0.76 * (0.5 + 0.5 * cos(a * 16))), 1.71 + 0.109 * sin(a * 8), 1.31)
        if (type === 'mind' || type === 'surprise') {
          const open =
            type === 'mind'
              ? keys(a, [
                  [0, 0],
                  [0.31, 0.15],
                  [0.55, 1],
                  [0.88, 0.77],
                  [1.78, 1],
                ])
              : 0.13
          tmp.set(d * (1.38 + 0.748 * open), 1.97 + 1.31 * open, 0.97 - 0.74 * open)
        }
        if (sweat && lead) {
          tmp.set(d * (1.093 - 0.75 * sin(a * 7)), 0.61, 1.44)
          head.localToWorld(tmp)
          torso.worldToLocal(tmp)
        }
        if (pump && lead) {
          const raise = keys(a, [
            [0, 0],
            [0.19, 0.24],
            [0.36, 1],
            [0.64, 0.41],
            [0.83, 1],
            [1.21, 0.76],
            [1.57, 0],
          ])
          tmp.set(d * (1.32 + 0.635 * raise), 1.18 + 1.97 * raise, 1.016 - 0.84 * raise)
        }
        if (type === 'capture')
          tmp.set(d * (1.58 + 0.21 * cos(a * 11)), 1.69 + 0.253 * sin(a * 11), 1.116)
        if (caught && lead) {
          tmp.set(0.43 * d, 0.213, 1.538)
          head.localToWorld(tmp)
          torso.worldToLocal(tmp)
        }
        if (win && !clap) {
          const pumpBeat = 0.5 + 0.5 * sin(a * 10 + d * 1.53)
          tmp.set(
            d * (1.862 + 0.24 * pumpBeat),
            p === 2 ? 2.21 + 0.49 * pumpBeat : 2.49 + 1.012 * pumpBeat,
            0.376,
          )
        }
        goal.lerp(tmp, w)
      }
      if ((thin ? !lead : lead) && wind > 0) {
        tmp.copy(release)
        // Cup the die from below, then open the fingers through release.
        const under = smooth((release.y - 0.72) / 0.84)
        tmp.x += (thin ? -sx : sx) * (0.53 - 0.228 * under)
        tmp.y -= 0.17 + 0.495 * under
        tmp.z += 0.529
        torso.worldToLocal(tmp)
        goal.lerp(tmp, wind)
      }
      arm.reach(goal, slump)
      arm.hand.rotation.set(
        0.316 +
          contact * 0.13 -
          ((thin ? !lead : lead) ? 1.36 * wind : 0) -
          (wave && lead ? 1.52 * w : 0),
        contact * (thin ? (sz === 1 ? pi : 0) : (-sx * pi) / 2) -
          d * fold * 1.48 -
          (clap ? d * w * 1.18 : 0),
        wave && lead ? 0.52 * w * sin(a * 15) : 0,
        'YXZ',
      )
      arm.fingers.forEach((joint, k) => {
        const beat = lead ? drum * Math.max(0, sin(17 * t - k * 1.46)) : 0
        joint.rotation.x =
          0.43 + 0.62 * tension - 1.47 * beat + (pump ? 0.88 * w : 0) - (wave ? 0.62 * w : 0)
        joint.position.y = 0.022 + 0.108 * beat
      })
    }
  }
  return { root, head, anchor, update, react }
}
