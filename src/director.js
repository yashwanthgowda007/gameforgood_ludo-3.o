import * as T from 'three'
import { legal, movePlan, forfeited } from './rules.js'
import { windup, playback } from './dice.js'
import { roomOrbitDistance } from './room-bounds.js'

export const modes = ['Cinematic Auto', 'Tactical Locked', 'Free Orbit']
const clamp = T.MathUtils.clamp
export function clutchRoll(s) {
  const row = s.pieces[s.turn]
  const partnerDone = s.rules?.format !== 'teams' || s.pieces[(s.turn + 2) % 4].every((v) => v === 56)
  if (
    partnerDone &&
    row.filter((v) => v === 56).length === row.length - 1 &&
    row.some((v) => v >= 50 && v < 56)
  )
    return true
  for (let face = 1; face <= 6; face++) {
    const trial = { ...s, face }
    if (legal(trial).some((i) => movePlan(trial, i).hits.length)) return true
  }
  return false
}
// Borrow up to 200 ms from the replay's stationary tail. All seats keep the same turn deadline.
export function focusTime(event, age) {
  const flight = (event.frames.length - 1) / playback
  const start =
    windup + Math.min(flight * 0.55, (event.bounces[0] ?? flight * playback * 0.55) / playback)
  const window = Math.min(0.4, (windup + flight - start) * 2)
  const elapsed = clamp(age - start, 0, window)
  return { age: age - elapsed * 0.5, blur: Math.sin((Math.PI * elapsed) / (window || 1)) }
}

export function director(camera, canvas, onDie) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let mode = modes.includes(localStorage.cameraMode)
    ? localStorage.cameraMode
    : reducedMotion.matches
      ? modes[1]
      : modes[0]
  let yaw = 0,
    pitch = 0.93,
    distance = 37.5,
    orbitYaw = 0,
    orbitPitch = 0.93,
    zoom = 1,
    previous,
    dragged = false,
    previewTime = 0
  const target = new T.Vector3(0, 0, 1.734),
    goal = new T.Vector3(),
    direction = new T.Vector3(),
    points = new Map()
  let reaction = null,
    clutch = false,
    shot = 'table',
    initialized = false
  function begin(s, t, impact) {
    if (s.phase === 'throw') clutch = clutchRoll(s)
    if (!s.face || s.phase === 'choose' || s.phase === 'throw') reaction = null
    if (
      s.phase === 'won' ||
      (s.phase === 'skip' && forfeited(s)) ||
      (s.phase === 'moving' && s.event.hits.length)
    ) {
      const start = s.phase === 'moving' ? impact : t
      reaction = {
        p: s.phase === 'moving' ? s.event.hits[0][0] : s.turn,
        start,
        end: start + (s.phase === 'won' ? 2.35 : 0.8),
      }
    }
  }
  function tick(s, t, age, players, die, wind, thin, preview = false) {
    const dt = clamp(t - (previous ?? t), 0, 0.06)
    previous = t
    const basePitch = thin ? 1.0 : 0.95
    goal.set(0, 0, thin ? 0.97 : 1.734)
    let heading = 0,
      elevation = basePitch,
      radius = 37.5
    const active = players[s.turn].root.position
    if (reaction && t >= reaction.end) reaction = null
    shot = 'table'
    if (preview) {
      shot = 'preview'
      if (!reducedMotion.matches) {
        previewTime += dt
        // Keep the far wall in frame as the camera arcs around the table.
        heading = 0.19 * Math.sin(previewTime * 0.16)
        elevation = basePitch - (thin ? 0.12 : 0.26) + 0.022 * Math.sin(previewTime * 0.12)
      }
      radius = thin ? 39.5 : 38.5
    } else if (mode === modes[2]) {
      shot = 'orbit'
      heading = orbitYaw
      elevation = orbitPitch
      radius *= zoom
    } else if (mode === modes[0]) {
      if (reaction && t >= reaction.start && t < reaction.end) {
        shot = 'reaction'
        const a = players[reaction.p].root.position
        goal.set(a.x * 0.78, 1.4, a.z * 0.78)
        elevation = 0.56
        radius = 29
      } else if (
        (s.phase === 'roll' && wind > 0) ||
        (s.phase === 'throw' && age < windup)
      ) {
        shot = 'shoulder'
        heading = Math.atan2(active.x, active.z) + 0.29
        elevation = 0.42
        goal.set(active.x * 0.52, 1.4, active.z * 0.52)
        radius = thin ? 18 : 22
      } else if (s.phase === 'throw' && age < windup + (s.event.frames.length - 1) / playback) {
        shot = 'follow'
        heading = Math.atan2(active.x, active.z) + 0.29
        elevation = 0.62
        goal.copy(die.position)
        radius = T.MathUtils.lerp(20, 12, clamp((age - windup) / 0.85, 0, 1))
      }
    }
    if (!initialized) {
      target.copy(goal)
      pitch = basePitch
      initialized = true
    }
    const gain = 1 - Math.exp(-dt * (shot === 'follow' ? 5 : 3.8))
    // Orbit in spherical coordinates to avoid traversing the board on opposite-seat changes.
    const delta = Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw))
    yaw += clamp(delta * gain, -dt * 1.65, dt * 1.65)
    pitch += (elevation - pitch) * gain
    distance += (radius - distance) * gain
    target.lerp(goal, gain)
    if (Math.abs(delta) < 0.00002) yaw = heading
    if (Math.abs(pitch - elevation) < 0.00002) pitch = elevation
    if (Math.abs(distance - radius) < 0.0002) distance = radius
    if (target.distanceToSquared(goal) < 0.00000004) target.copy(goal)
    direction.setFromSphericalCoords(1, Math.PI / 2 - pitch, yaw)
    camera.position.copy(target).addScaledVector(direction, roomOrbitDistance(target, direction, distance))
    camera.lookAt(target)
    camera.updateMatrixWorld()
    return shot
  }
  const pairDistance = () => {
    const [a, b] = points.values()
    return a.distanceTo(b)
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== modes[2] || (e.isPrimary && onDie(e)) || e.button !== 0) return
    if (!points.size) dragged = false
    points.set(e.pointerId, new T.Vector2(e.clientX, e.clientY))
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    const p = points.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (!dragged && points.size === 1 && Math.hypot(dx, dy) < 4) return
    dragged = true
    const before = points.size === 2 ? pairDistance() : 0
    p.set(e.clientX, e.clientY)
    if (before) zoom = clamp((zoom * before) / Math.max(1, pairDistance()), 0.48, 1.12)
    else {
      orbitYaw -= dx * 0.006
      orbitPitch = clamp(orbitPitch + dy * 0.005, 0.44, 1.22)
    }
  })
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(name, (e) => points.delete(e.pointerId))
  canvas.addEventListener(
    'click',
    (e) => {
      if (dragged) {
        e.stopImmediatePropagation()
        dragged = false
      }
    },
    true,
  )
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (mode !== modes[2]) return
      e.preventDefault()
      zoom = clamp(zoom * Math.exp(clamp(e.deltaY, -150, 150) * 0.0015), 0.48, 1.12)
    },
    { passive: false },
  )
  function cancelGesture() {
    dragged = false
    for (const id of points.keys()) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    }
    points.clear()
  }
  window.addEventListener('blur', cancelGesture)
  document.addEventListener('visibilitychange', cancelGesture)
  return {
    cancelGesture,
    begin,
    tick,
    reset() {
      reaction = null
      clutch = false
      cancelGesture()
      orbitYaw = 0
      orbitPitch = 0.93
      zoom = 1
      // The damped camera keeps its current pose while returning to the table.
      goal.set(0, 0, 1.734)
    },
    get mode() {
      return mode
    },
    get clutch() {
      return clutch
    },
    setMode(next) {
      if (!modes.includes(next) || next === mode) return mode
      mode = next
      localStorage.cameraMode = mode
      cancelGesture()
      if (mode === modes[2]) {
        orbitYaw = yaw
        orbitPitch = clamp(pitch, 0.44, 1.22)
        zoom = clamp(camera.position.distanceTo(target) / 37.5, 0.48, 1.12)
      }
      return mode
    },
    cycle() {
      return this.setMode(modes[(modes.indexOf(mode) + 1) % modes.length])
    },
  }
}
