import * as T from 'three'
import { ball, box, group, light, ring, radial } from './art.js'
import { colors, coords, index, movePlan, placements } from './rules.js'

const clamp = T.MathUtils.clamp
const lerp = T.MathUtils.lerp
const unit = (n) => clamp(n, 0, 1)
const smooth = (n) => n * n * (3 - 2 * n)
const arch = (n) => 4 * n * (1 - n)

// Include the incoming pawn in each visited square before packing its occupants.
// This also gives every captured pawn a separate launch position at impact.
function hopLayouts(pieces, move) {
  const rows = pieces.map((row) => [...row])
  const layouts = [placements(rows)]
  const landing = move.via ?? move.to
  for (let step = move.from + 1; step <= landing; step++) {
    rows[move.p][move.i] = step
    layouts.push(placements(rows))
  }
  for (let step = landing; step !== move.to;) {
    step += Math.sign(move.to - landing)
    rows[move.p][move.i] = step
    layouts.push(placements(rows))
  }
  return layouts
}

function ghostPath(scene) {
  const path = group(scene)
  const glow = new T.MeshBasicMaterial({ transparent: true, opacity: 0.84, depthWrite: false })
  const core = light(0xfff6bd)
  const links = Array.from({ length: 9 }, () => {
    const link = group(path)
    box(link, glow, 0, 0, 0.5, 0.255, 0.035, 1, 0.014)
    box(link, core, 0, 0.029, 0.5, 0.073, 0.038, 1, 0.017)
    ball(link, core, 0, 0.052, 0.94, 0.1, 0.052, 0.094)
    return link
  })
  const target = group(path)
  const fill = new T.MeshBasicMaterial({ transparent: true, opacity: 0.43, depthWrite: false })
  box(target, fill, 0, 0, 0, 0.94, 0.035, 0.94, 0.016)
  for (const dx of [-1, 1])
    for (const dz of [-1, 1]) {
      box(target, core, dx * 0.318, 0.055, dz * 0.434, 0.295, 0.048, 0.082, 0.023)
      box(target, core, dx * 0.434, 0.055, dz * 0.318, 0.082, 0.048, 0.295, 0.023)
    }
  const halo = ring(target, core, 0, 0.08, 0, 0.266, 0.034)
  path.traverse((o) => {
    o.castShadow = false
    o.receiveShadow = false
  })
  path.visible = false
  function show(s, i) {
    path.visible = i !== null
    if (i === null) return
    const move = movePlan(s, i)
    const layouts = hopLayouts(s.pieces, move)
    glow.color.set(colors[move.p])
    fill.color.set(move.hits.length ? 0xff7f23 : colors[move.p])
    links.forEach((link, j) => {
      link.visible = j + 1 < layouts.length
      if (!link.visible) return
      const a = layouts[j][move.p][i],
        b = layouts[j + 1][move.p][i]
      const y = a.base + 0.15
      const nextY = b.base + 0.15
      const delta = new T.Vector3(b.x - a.x, nextY - y, b.z - a.z)
      link.position.set(a.x, y, a.z)
      link.scale.z = delta.length()
      link.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), delta.normalize())
    })
    const [x, z] = coords(move.p, i, move.to)
    target.position.set(x, move.to === 56 ? 0.35 : 0.215, z)
    target.scale.setScalar(move.to === 56 ? 0.48 : 1)
  }
  function tick(t) {
    if (!path.visible) return
    fill.opacity = 0.62 + 0.14 * Math.sin(7 * t)
    halo.scale.setScalar(0.86 + 0.19 * Math.sin(7 * t))
  }
  return { show, tick }
}

function landingEffects(scene) {
  const dustMaterial = new T.SpriteMaterial({
    map: radial,
    color: 0xffe3a6,
    transparent: true,
    depthWrite: false,
    opacity: 0.66,
  })
  const dust = Array.from({ length: 28 }, (_, i) => {
    const fleck = i % 3 === 0 ? ball(scene, light(0xffecab), 0, 0, 0, 0.07) : new T.Sprite(dustMaterial)
    if (fleck instanceof T.Sprite) scene.add(fleck)
    fleck.castShadow = fleck.receiveShadow = false
    fleck.visible = false
    return { fleck, start: -10, x: 0, y: 0, z: 0, angle: 0, reach: 0 }
  })
  const wave = ring(
    scene,
    new T.MeshBasicMaterial({ color: 0xffdec0, transparent: true, depthWrite: false }),
    0,
    0,
    0,
    1,
    0.07,
  )
  wave.castShadow = wave.receiveShadow = false
  wave.visible = false
  let cursor = 0,
    impact = -10
  function puff(x, y, z, time, scale = 1) {
    for (let j = 0; j < 7; j++) {
      const particle = dust[cursor++ % dust.length]
      Object.assign(particle, {
        x,
        y,
        z,
        start: time,
        angle: j * 2.4 + cursor * 0.41,
        reach: scale * (0.44 + 0.15 * (j % 4)),
      })
    }
  }
  function shock(x, z, time, color) {
    impact = time
    wave.position.set(x, 0.245, z)
    wave.material.color.set(color).lerp(new T.Color(0xfff0a2), 0.5)
    puff(x, 0.24, z, time, 2.2)
  }
  function tick(t) {
    for (const p of dust) {
      const u = (t - p.start) / 0.29
      p.fleck.visible = u >= 0 && u < 1
      if (!p.fleck.visible) continue
      const dist = p.reach * (0.28 + 0.72 * u)
      p.fleck.position.set(
        p.x + Math.sin(p.angle) * dist,
        p.y + 0.04 + arch(u) * 0.23,
        p.z + Math.cos(p.angle) * dist,
      )
      p.fleck.scale.setScalar((p.fleck instanceof T.Sprite ? 0.45 : 0.083) * (1 - u))
    }
    const u = (t - impact) / 0.32
    wave.visible = u >= 0 && u < 1
    if (wave.visible) {
      wave.scale.setScalar(0.25 + 1.35 * (1 - (1 - u) ** 2))
      wave.material.opacity = 1 - u
    }
  }
  function reset() {
    impact = -Infinity
    for (const particle of dust) {
      particle.start = -Infinity
      particle.fleck.visible = false
    }
    wave.visible = false
  }
  return { puff, shock, tick, reset }
}

export function pawnMotion(scene, pawns, sound) {
  const route = ghostPath(scene)
  const effects = landingEffects(scene)
  const trail = Array.from({ length: 4 }, () => {
    const spark = ball(scene, light(0x43ffe8), 0, 0, 0, .07)
    spark.castShadow = false
    return spark
  })
  let layouts = null,
    final,
    landings = 0,
    homeLanded = false,
    lastPreview = null
  function reset(s, newMatch = false) {
    if (newMatch) effects.reset()
    final = placements(s.pieces)
    layouts = null
    if (s.phase === 'moving') {
      const move = s.event
      const before = s.pieces.map((row) => [...row])
      before[move.p][move.i] = move.from
      for (const [p, i] of move.hits) before[p][i] = (index(move.p, move.to) - index(p, 0) + 52) % 52
      layouts = hopLayouts(before, move)
    }
    landings = 0
    homeLanded = false
    lastPreview = null
    route.show(s, null)
  }
  function preview(s, i) {
    if (i === lastPreview) return
    lastPreview = i
    route.show(s, i)
  }
  function tick(s, time, age, allowed, focus) {
    const move = s.event
    const ms = Math.max(0, age * 1000)
    const count = layouts ? layouts.length - 1 : 0
    const progress = layouts ? Math.min(count, ms / move.hopMs) : 0
    const landed = Math.floor(progress)
    const hop = Math.min(landed, count - 1)
    const u = progress - hop
    const returnProgress = layouts ? unit((ms - move.impactMs) / (move.returnMs || 85)) : 0
    for (const spark of trail) spark.visible = false
    if (landed > landings) {
      landings = landed
      const spot = layouts[landed][move.p][move.i]
      effects.puff(spot.x, spot.base, spot.z, time)
      if (move.via !== undefined && landed > move.via - move.from && move.to > move.via)
        effects.shock(spot.x, spot.z, time, 0x27ffe1)
      sound('step')
      if (landed === count && move.hits.length) {
        const [x, z] = coords(move.p, move.i, move.to)
        effects.shock(x, z, time, colors[move.p])
        sound('capture')
        sound('cheer')
      }
    }
    const returning = layouts && landed === count
    pawns.forEach((row, p) =>
      row.forEach(({ root, piece, highlight, under }, i) => {
        const end = final[p][i]
        root.visible = !!end
        if (!end) return
        let { x, z, base, scale } = end
        let lift = 0,
          stretch = 1,
          tilt = 0
        if (layouts) {
          const a = returning ? layouts[count][p][i] : layouts[hop][p][i]
          const b = returning ? end : layouts[hop + 1][p][i]
          const captured = returning && move.hits.some(([q, j]) => q === p && j === i)
          const k = returning
            ? captured
              ? returnProgress
              : smooth(unit(returnProgress * 2))
            : smooth(u)
          x = lerp(a.x, b.x, k)
          z = lerp(a.z, b.z, k)
          base = lerp(a.base, b.base, k)
          scale = lerp(a.scale, b.scale, k)
          if (captured) {
            const peak = 1.35 + 0.22 * Math.hypot(b.x - a.x, b.z - a.z)
            lift = peak * arch(k)
            tilt = Math.sign(b.x - a.x) * 0.55 * Math.sin(Math.PI * 2 * k)
            stretch = 1 + 0.14 * Math.sin(2 * Math.PI * k)
            if (k === 1 && !homeLanded) effects.puff(x, base, z, time, 1.4)
          } else if (p === move.p && i === move.i) {
            if (!returning) {
              const boost = move.via !== undefined && move.to > move.via && hop >= move.via - move.from
              lift = (boost ? 1.15 : move.from < 0 ? 1.64 : 0.72) * arch(u)
              if (boost) trail.forEach((spark, j) => {
                const delay = u - (j + 1) * .12
                if (delay <= 0) return
                const progress = smooth(delay)
                spark.visible = true
                spark.position.set(lerp(a.x, b.x, progress), lerp(a.base, b.base, progress) + 1.15 * arch(delay) + .28,
                  lerp(a.z, b.z, progress))
                spark.scale.setScalar(.12 - j * .02)
              })
              stretch =
                1 + 0.14 * Math.sin(u * Math.PI * 2) - 0.15 * Math.exp(-((u - 0.92) ** 2) / 0.008)
            } else {
              stretch = 1 - 0.19 * (1 - unit((ms - move.impactMs) / 95)) ** 2
            }
          }
        }
        const movable = p === s.turn && allowed.includes(i)
        highlight.visible = movable
        if (movable) {
          highlight.scale.setScalar(1 + 0.12 * Math.sin(8 * time))
          highlight.material.color.set(i === focus ? 0xffffff : 0xfff085)
          lift += 0.09 + 0.08 * Math.sin(time * 7) + (i === focus ? 0.21 : 0)
        }
        root.position.set(x, base, z)
        root.scale.setScalar(scale)
        piece.position.y = lift / scale
        piece.rotation.z = tilt
        const width = 1 / Math.sqrt(stretch)
        piece.scale.set(width, stretch, width)
        under.scale.set(1.48 / (1 + lift * 0.34), 1.48 / (1 + lift * 0.34), 1)
      }),
    )
    if (returning && returnProgress === 1 && move.hits.length && !homeLanded) {
      homeLanded = true
      sound('step')
    }
    effects.tick(time)
    route.tick(time)
  }
  return { reset, preview, tick }
}
