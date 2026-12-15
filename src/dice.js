import { World, Box, Body, Vec3, Cylinder, Quaternion, Sphere } from 'cannon-es'
import { coords, placements, rotate, safe, track } from './track.js'

export const rail = 7.59,
  railHeight = 0.57,
  podium = 0.84
export const size = 1.37
export const faceAxes = [
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, -1],
  [0, -1, 0],
]
export const sign = [
  [-1, 1],
  [-1, -1],
  [1, -1],
  [1, 1],
]
export function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

export const windup = 0.66,
  playback = 82
export class DiceReplayError extends Error {}
const gravity = 38
const hz = 120
const restSteps = 24
const flat = Math.cos(10 * Math.PI / 180)
const cocked = Math.cos(15 * Math.PI / 180)
const clip = (x, min, max, def) => (Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : def)
export function sanitize(input) {
  return {
    power: clip(input?.power, 0, 1, 0.52),
    angle: clip(input?.angle, -1, 1, 0),
    spin: clip(input?.spin, -1, 1, 0.17),
  }
}
export function launch(player, input) {
  const [sx, sz] = sign[player],
    { power, angle, spin } = sanitize(input)
  const position = [sx * 8.26, 2.14, sz * 7.63]
  const heading = Math.atan2(-position[0], -position[2]) + angle * 0.335
  const speed = 12.35 + power * 6.4
  return {
    position,
    velocity: [Math.sin(heading) * speed, 11.1 + power * 1.28, Math.cos(heading) * speed],
    spin,
  }
}

// Integrate the same damped ballistic motion as the rigid body before impact.
export function forecast(player, input) {
  const { position, velocity } = launch(player, input)
  const path = [position.slice()],
    damping = Math.pow(0.78, 1 / 120)
  for (let i = 1; i <= 84; i++) {
    for (let j = 0; j < 3; j++) {
      velocity[j] = velocity[j] * damping - (j === 1 ? gravity / 120 : 0)
      position[j] += velocity[j] / 120
    }
    if (position[1] < 1.12) break
    if (i % 4 === 0) path.push(position.slice())
  }
  return path
}

function table(spots) {
  const world = new World({ gravity: new Vec3(0, -gravity, 0) })
  world.defaultContactMaterial.restitution = 0.31
  world.defaultContactMaterial.friction = 0.58
  const walls = new Set(),
    obstacles = []
  function fixed(shape, x, y, z) {
    const body = new Body({ mass: 0, shape, position: new Vec3(x, y, z) })
    world.addBody(body)
    return body
  }
  fixed(new Box(new Vec3(8, 0.2, 8)), 0, -0.16, 0)
  track.forEach(([x, z], i) => {
    if (safe(i)) fixed(new Cylinder(0.39, 0.39, 0.10, 10), x, 0.09, z)
  })
  for (const side of [-1, 1]) {
    walls.add(
      fixed(new Box(new Vec3(0.32, railHeight / 2, 8.3)), side * (rail + 0.32), railHeight / 2, 0),
    )
    walls.add(
      fixed(new Box(new Vec3(8.3, railHeight / 2, 0.32)), 0, railHeight / 2, side * (rail + 0.32)),
    )
  }
  for (const x of [-4.5, 4.5])
    for (const z of [-4.5, 4.5]) {
      fixed(new Box(new Vec3(2.97, 0.12, 2.97)), x, 0.11, z)
      for (const dx of [-1.14, 1.14])
        for (const dz of [-1.14, 1.14]) fixed(new Cylinder(0.9, 0.96, 0.21, 12), x + dx, 0.335, z + dz)
    }
  fixed(new Cylinder(podium, podium, 0.42, 16), 0, 0.21, 0)
  obstacles.push(fixed(new Cylinder(0.71, 0.56, 0.94, 12), 0, 0.89, 0))
  for (const { x, z, base, scale } of spots.flat()) {
    const token = fixed(new Sphere(0.426 * scale), x, base + 0.956 * scale, z)
    token.addShape(
      new Cylinder(0.33 * scale, 0.44 * scale, 0.74 * scale, 10),
      new Vec3(0, -0.586 * scale, 0),
    )
    obstacles.push(token)
  }
  return { world, walls, obstacles }
}
const axes = faceAxes.map((v) => new Vec3(...v))
function topFace(q) {
  const up = axes.map((v) => q.vmult(v).y)
  const top = Math.max(...up)
  return { face: up.indexOf(top) + 1, top }
}
function nudge(die, obstacles, rng, count) {
  const { x, z } = die.position
  const away = Math.hypot(x, z) < 2.5 ? 1 : -0.12
  let dx = x * away,
    dz = z * away
  if (Math.abs(x) > 1 && Math.abs(z) > 1) {
    if (Math.abs(x) < Math.abs(z)) dx -= Math.sign(x) * 1.7
    else dz -= Math.sign(z) * 1.7
  }
  for (const b of obstacles) {
    const u = x - b.position.x,
      v = z - b.position.z
    const w = Math.max(0, 2 - u * u - v * v)
    dx += w * u
    dz += w * v
  }
  const heading = Math.atan2(dx, dz) + (rng() - 0.5) * 1.8
  const push = 1.73 + 0.54 * count
  die.applyImpulse(
    new Vec3(push * Math.sin(heading), 2.27 + 0.41 * count, push * Math.cos(heading)),
    new Vec3(0.31 * (rng() - 0.5), 0.48, 0.28 * (rng() - 0.5)),
  )
}

export function simulate(player, seed, input, spots = [], drop) {
  const rng = random(seed),
    { world, walls, obstacles } = table(spots)
  const { position, velocity, spin } = launch(player, input)
  const die = new Body({
    mass: 1,
    shape: new Box(new Vec3(size / 2, size / 2, size / 2)),
    linearDamping: 0.22,
    angularDamping: 0.31,
  })
  die.position.set(position[0], position[1], position[2])
  die.velocity.set(velocity[0], velocity[1], velocity[2])
  die.quaternion.setFromEuler(rng() * 6, rng() * 6, rng() * 6)
  die.angularVelocity.set(
    velocity[2] * 0.94 + rng() * 8 - 4,
    spin * 28 + rng() * 6 - 3,
    -velocity[0] * 1.22 + rng() * 10 - 5,
  )
  if (drop) {
    die.position.set(drop[0], 2.8, drop[1])
    die.velocity.set(0, 2.5, 0)
    die.quaternion.setFromEuler(0, rng() * Math.PI, 0)
    die.angularVelocity.set(0, 1.4, 0)
  }
  world.addBody(die)
  const frames = [],
    bounces = [],
    nudges = []
  let railHits = 0,
    tokenHits = 0,
    entered = false,
    escaped = false,
    settled = false,
    levelSteps = 0,
    tiltedSteps = 0
  die.addEventListener('collide', ({ body, contact }) => {
    if (walls.has(body)) railHits++
    if (obstacles.includes(body) && body !== obstacles[0]) tokenHits++
    if (
      Math.abs(contact.getImpactVelocityAlongNormal()) > 1.55 &&
      frames.length - (bounces.at(-1) ?? -10) > 3
    )
      bounces.push(frames.length)
  })
  const sample = () => frames.push([...die.position.toArray(), ...die.quaternion.toArray()])
  for (let i = 0; i < 3.5 * hz; i++) {
    if (i % 2 === 0) sample()
    world.step(1 / hz)
    die.updateAABB()
    const { lowerBound: lo, upperBound: hi } = die.aabb
    const extent = Math.max(-lo.x, hi.x, -lo.z, hi.z)
    if (Math.max(Math.abs(die.position.x), Math.abs(die.position.z)) <= rail - Math.sqrt(3) * size / 2) entered = true
    // The launch starts outside the rail in the player's hand. Once inside,
    // reject outbound trajectories at the rail before publishing the replay.
    if (entered && extent > rail + 0.012) {
      escaped = true
      break
    }
    // Discrete impacts can penetrate the thin deck between solver steps.
    // Keep contact with the floor for the velocity solver on the next step.
    if (lo.y < 0.039) {
      die.position.y += 0.039 - lo.y
      die.aabbNeedsUpdate = true
    }
    const slow = entered && die.velocity.lengthSquared() < 0.18 ** 2 &&
      die.angularVelocity.lengthSquared() < 0.24 ** 2 &&
      world.contacts.some((c) => (c.bi === die && c.ni.y < -0.45) || (c.bj === die && c.ni.y > 0.45))
    const top = slow ? topFace(die.quaternion).top : 0
    levelSteps = slow && top >= flat ? levelSteps + 1 : 0
    tiltedSteps = slow && top < cocked ? tiltedSteps + 1 : 0
    if (levelSteps >= restSteps) {
      die.sleep()
      settled = true
      break
    }
    if (tiltedSteps < restSteps) continue
    if (nudges.length === 3) break
    nudge(die, obstacles, rng, nudges.length)
    nudges.push(frames.length)
    levelSteps = tiltedSteps = 0
  }
  sample()
  const { face, top } = topFace(die.quaternion)
  return {
    frames,
    bounces,
    railHits,
    tokenHits,
    nudges,
    escaped,
    settled: entered && settled,
    face,
    top,
    restSteps: levelSteps,
    sleeping: die.sleepState === Body.SLEEPING,
  }
}

// A cube has identical inertia and contact geometry after any cube symmetry.
// Choose the pip orientation ONCE in body space, before any frame is displayed.
export function orient(frames, from, to) {
  const symmetry = new Quaternion().setFromVectors(axes[to - 1], axes[from - 1])
  return frames.map(([x, y, z, ...rot]) => {
    const q = new Quaternion(...rot).mult(symmetry)
    return [x, y, z, ...q.toArray()].map((v) => Math.round(v * 100000) / 100000)
  })
}

function uniform(limit) {
  const buf = new Uint32Array(1)
  do {
    crypto.getRandomValues(buf)
  } while (buf[0] >= 4294967296 - (4294967296 % limit))
  return buf[0] % limit
}

export function roll(player, input, pieces = [], draw = uniform) {
  const face = draw(6) + 1
  const spots = placements(pieces)
  const params = sanitize(input)
  for (let trial = 0; trial <= 20; trial++) {
    const seed = (draw(4294967296) + Math.imul(trial, 0x9e3779b9)) >>> 0
    const drop = trial === 20 ? clearLanding(player, spots.flat()) : undefined
    const sim = simulate(player, seed, params, spots, drop)
    // A recovery impulse can restart a die that already looks stationary.
    // Keep that recovery in the solver, and only show uninterrupted throws.
    if (sim.settled && sim.top > 0.9997 && !sim.nudges.length && (sim.frames.length < 167 || trial >= 2)) {
      const frames = orient(sim.frames, sim.face, face)
      return {
        face,
        params,
        frames,
        bounces: sim.bounces,
        nudges: sim.nudges,
        duration: Math.ceil(1000 * (windup + (frames.length - 1) / playback + 0.24)),
      }
    }
    // Escapes and irrecoverable jams are never shown. Keep the selected face.
    if (trial >= 12) {
      params.angle = clip(params.angle + (draw(2001) - 1000) / 4500, -1, 1, 0)
      params.power = 0.9 * params.power + 0.05
    }
  }
  throw new DiceReplayError('No clean dice replay could be generated.')
}

// A blocked lane implies that a pawn has vacated a yard pedestal. Either
// site supports a short vertical toss, using the same contacts and rest test.
function clearLanding(player, spots) {
  const lane = rotate([0, 4], player)
  if (spots.every((spot) => Math.hypot(spot.x - lane[0], spot.z - lane[1]) > 2)) return lane
  for (let corner = 0; corner < 4; corner++) {
    for (let i = 0; i < 4; i++) {
      const pad = coords((player + corner) % 4, i, -1)
      if (spots.every((spot) => Math.hypot(spot.x - pad[0], spot.z - pad[1]) > 1.7)) return pad
    }
  }
}
