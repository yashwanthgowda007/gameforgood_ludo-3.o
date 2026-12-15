import * as T from 'three'
import { ball, box, group, light, ring } from './art.js'
import { track } from './track.js'
import { activeBoardEvent } from './director-rules.js'

export function boardEvents(scene, pawns) {
  const bounty = group(scene)
  ring(bounty, light(0xffba37), 0, 0, 0, 0.57, 0.046)
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * Math.PI / 5
    box(bounty, light(0xff512b), Math.cos(a) * 0.57, 0, Math.sin(a) * 0.57, .18, .08, .12, .02)
  }
  const storm = group(scene)
  const sparks = Array.from({ length: 6 }, (_, i) => ball(storm, light(i % 2 ? 0xffffff : 0xc477ff), 0, 0, 0, .075))
  const bolt = new T.Line(new T.BufferGeometry().setFromPoints([
    new T.Vector3(-.2, 1.1, 0), new T.Vector3(.12, .72, .12), new T.Vector3(-.14, .53, 0), new T.Vector3(.09, .12, .04),
  ]), new T.LineBasicMaterial({ color: 0xeab3ff }))
  storm.add(bolt)
  ring(storm, light(0x961fff), 0, .075, 0, .42, .035)
  const turbo = group(scene)
  box(turbo, light(0x0b544f), 0, .075, 0, .83, .065, .83, .12)
  for (const z of [-.24, 0, .24]) for (const side of [-1, 1]) {
    const bar = box(turbo, light(0x36ffe3), side * .12, .117, z, .33, .035, .055, .016)
    bar.rotation.y = side * .55
  }
  const shield = group(scene)
  ring(shield, light(0x6dbdff), 0, .14, 0, .56, .035)
  const dome = new T.Mesh(new T.SphereGeometry(.58, 24, 12, 0, 2 * Math.PI, 0, Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x5ab8ff, opacity: .32, transparent: true, depthWrite: false, side: T.DoubleSide }))
  dome.position.y = .14
  shield.add(dome)
  const props = { BOUNTY_RING: bounty, STORM_HAZARD: storm, TURBO_BOOST: turbo, SAFE_SHIELD: shield }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  Object.values(props).forEach(prop => {
    prop.visible = false
    prop.traverse(mesh => { mesh.castShadow = mesh.receiveShadow = false })
  })
  return function tick(s, t) {
    const active = activeBoardEvent(s)
    for (const [type, prop] of Object.entries(props)) prop.visible = type === active?.type
    if (!active) return
    const prop = props[active.type]
    const [x, z] = track[active.tile]
    prop.position.set(x, 0, z)
    if (active.type === 'BOUNTY_RING') {
      prop.position.copy(pawns[active.p][active.i].root.position)
      prop.position.y += .23
      prop.rotation.y = reduced.matches ? 0 : t * 2
    } else if (active.type === 'STORM_HAZARD') {
      const time = reduced.matches ? 0 : t
      bolt.rotation.y = time * 6
      sparks.forEach((spark, i) => spark.position.set(.34 * Math.sin(time * 8 + i), .2 + .85 * ((time * 2 + i / 6) % 1), .34 * Math.cos(time * 8 + i)))
    } else if (active.type === 'TURBO_BOOST') {
      const [a, b] = track[(active.tile + 1) % 52]
      prop.rotation.y = Math.atan2(x - a, z - b)
    } else {
      dome.material.opacity = reduced.matches ? .32 : .32 + .08 * Math.sin(t * 3)
    }
  }
}
