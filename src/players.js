import * as T from 'three'
import { animateRig, makeArm } from './motion.js'
import { group, ball, cyl, pi, ring, curve, mesh, batch, light, shadow, gold } from './art.js'
import { colors } from './rules.js'
import { sign } from './dice.js'

const ink = 0x221524,
  cream = 0xfff3dc,
  blush = 0xff8b83
const shine = light(0xfffdf4)
function ear(head, p, side, fur) {
  const a = group(head, side * (p === 3 ? 0.69 : 1.08), 1.03, 0)
  a.rotation.z = -side * [0.49, 0.35, 0.4, 0.23][p]
  if (p === 0) {
    const shape = new T.Shape()
    shape.moveTo(-0.7, -0.25)
    shape.quadraticCurveTo(-0.67, 0.45, -0.1, 1.1)
    shape.quadraticCurveTo(0, 1.22, 0.105, 1.1)
    shape.quadraticCurveTo(0.64, 0.43, 0.7, -0.25)
    const geo = new T.ExtrudeGeometry(shape, {
      depth: 0.32,
      bevelSegments: 5,
      bevelSize: 0.085,
      bevelThickness: 0.13,
    })
    mesh(a, geo, fur, 0, 0, -0.22)
    mesh(a, geo, 0x57242a, 0, 0, 0.095).scale.set(0.75, 0.78, 0.58)
    mesh(a, geo, 0xff9787, 0, 0.01, 0.23).scale.set(0.55, 0.55, 0.35)
  } else if (p === 3) {
    ball(a, fur, 0, 0.87, 0, 0.49, 1.37, 0.41)
    ball(a, 0xff9ca9, 0, 0.99, 0.285, 0.29, 0.99, 0.161)
  } else {
    ball(a, p === 1 ? ink : fur, 0, 0.112, 0, 0.64, 0.622, 0.485)
    ball(a, p === 1 ? 0x513447 : 0x8a4030, 0, 0.122, 0.348, 0.425, 0.416, 0.17)
  }
  return a
}

export function character(scene, p) {
  const [sx, sz] = sign[p],
    fur = [0xff6a1a, 0xfff9e6, 0xc77635, 0xfff8ef][p]
  const shirt = colors[p],
    paws = [0x692931, ink, 0xa74e29, 0xffefec][p]
  const root = group(scene, 10.83 * sx, -1.54, 5.2 * sz),
    stand = group(root)
  cyl(stand, 0x4a2021, 0, -0.78, 0, 2.13, 1.29, 1.97, 16)
  cyl(stand, 0x9a502b, 0, -0.168, 0, 2.035, 0.3, 2.035, 32)
  cyl(stand, 0xe19753, 0, -0.034, 0, 1.917, 0.11, 1.917)
  ring(stand, 0xb55e2f, 0, 0.027, 0, 1.74, 0.036)
  ring(stand, 0xaa5423, 0, 0.027, 0, 1.52, 0.019)
  ring(stand, shirt, 0, -0.222, 0, 2.045, 0.056)
  for (let i = 0; i < 16; i++) {
    const a = (2 * pi * i) / 16
    cyl(
      stand,
      i % 2 ? 0x6e3827 : 0x783923,
      Math.cos(a) * 1.91,
      -0.884,
      Math.sin(a) * 1.91,
      0.23,
      1.16,
      0.17,
      8,
    )
  }
  shadow(stand, 0, 0.042, 0, 3.67, 2.85)
  batch(stand)
  const feet = []
  const body = group(root),
    torso = group(body)
  torso.rotation.y = -sx * 0.29
  const arms = [-1, 1].map((d) => makeArm(torso, d, shirt, paws))
  for (const d of [-1, 1]) {
    feet.push(ball(body, paws, 0.54 * d, 0.35, 0.282, 0.49, 0.38, 0.661))
    ball(torso, shirt, 0.52 * d, 0.632, 0.036, 0.425, 0.424, 0.432)
  }
  const chest = ball(torso, shirt, 0, 1.25, 0, 1.017, 1.1, 0.866)
  ball(torso, cream, 0, 1.18, 0.65, 0.6, 0.634, 0.245)
  const scarf = ring(torso, shirt, 0, 1.825, 0, 0.944, 0.207)
  chest.material=chest.material.clone()
  scarf.material=scarf.material.clone()
  arms.forEach(({sleeve,forearm})=>{sleeve.material=sleeve.material.clone();forearm.material=forearm.material.clone()})
  scarf.scale.z = 0.919
  const lapel=ball(torso, shirt, -0.51, 1.5, 0.805, 0.284, 0.621, 0.147)
  lapel.rotation.z = -0.397
  lapel.material=lapel.material.clone()
  ball(torso, gold, 0, 1.66, 0.948, 0.18, 0.18, 0.095)
  if (p === 0) {
    const tail = group(torso, -0.82, 0.46, -0.54)
    tail.rotation.z = 1.052
    ball(tail, fur, 0, 0.69, 0, 0.64, 1.26, 0.575)
    ball(tail, cream, 0, 1.48, 0, 0.534, 0.761, 0.49)
  }
  const head = group(torso, 0, 3, -0.05),
    skin = group(head)
  const headwear=group(head)
  const crown=ring(headwear,gold,0,1.09,0,.78,.064)
  const crownGems=[-1,0,1].map(x=>ball(headwear,0xffe296,x*.45,1.14,.755,.105,.13,.075))
  const halo=ring(headwear,new T.MeshStandardMaterial({color:0xb5dcff,emissive:0x86c5ff,emissiveIntensity:1.1,metalness:.34,roughness:.24}),0,1.24,-.1,.91,.034)
  headwear.visible=false
  ball(skin, fur, 0, 0, 0, 1.754, 1.438, 1.367)
  ball(skin, fur, 0, -0.333, 0.107, 1.827, 1.133, 1.343)
  const ears = [],
    eyes = [],
    eyelids = [],
    brows = []
  for (const d of [-1, 1]) {
    ears.push(ear(head, p, d, fur))
    if (p === 0) {
      ball(skin, cream, 0.777 * d, -0.557, 0.877, 0.984, 0.579, 0.5).rotation.z = d * 0.247
      for (const h of [0, 0.36])
        ball(skin, h ? cream : fur, d * 1.48, -0.279 - h, 0.31, 0.556, 0.279, 0.41).rotation.z = d * 0.35
    }
    if (p === 1) {
      const patch = ball(skin, 0x302334, d * 0.816, 0.026, 1.186, 0.558, 0.669, 0.226)
      patch.rotation.order = 'YXZ'
      patch.rotation.y = d * 0.45
      patch.rotation.z = d * 0.51
    }
    const x = d * 0.754,
      z = p === 1 ? 1.422 : 1.304
    const eye = group(head, x, 0.045, z)
    eye.rotation.y = 0.34 * d
    ball(eye, ink, 0, 0, 0, 0.213, 0.284, 0.136)
    ball(eye, shine, -0.059, 0.094, 0.122, 0.066)
    ball(eye, shine, 0.07, -0.069, 0.121, 0.028)
    eyes.push(eye)
    const lid = group(head, x, 0.062, z + 0.045)
    curve(
      lid,
      ink,
      [
        [-0.218, 0, 0.06],
        [0, 0.154, 0.09],
        [0.218, 0, 0.06],
      ],
      0.052,
    )
    eyelids.push(lid)
    ball(skin, blush, d * 1.086, -0.307, p === 1 ? 1.315 : 1.167, 0.238, 0.115, 0.062).rotation.y =
      d * 0.492
    const brow = ball(
      head,
      p === 0 ? 0x702429 : 0x503438,
      d * 0.782,
      p === 1 ? 0.726 : 0.514,
      p === 1 ? 1.017 : 1.185,
      0.203,
      0.063,
      0.066,
    )
    brow.rotation.y = d * 0.39
    brows.push(brow)
  }
  if (p === 0) {
    for (let j = -1; j < 2; j++)
      ball(skin, fur, j * 0.24, 1.349, 0.19, 0.203, 0.48, 0.295).rotation.z = -0.52 + j * 0.24
  }
  ball(skin, p === 2 ? 0xffdb9a : cream, 0, -0.373, 1.306, 0.649, 0.475, 0.242)
  ball(skin, p === 3 ? 0xee6c74 : ink, 0, -0.18, 1.557, p === 3 ? 0.124 : 0.207, 0.126, 0.102)
  const smile = group(head)
  for (const d of [-1, 1])
    curve(
      smile,
      ink,
      [
        [0, -0.282, 1.568],
        [0.132 * d, -0.414, 1.561],
        [0.295 * d, -0.329, 1.523],
      ],
      0.038,
    )
  const frown = curve(
    head,
    ink,
    [
      [-0.212, -0.496, 1.504],
      [0, -0.37, 1.564],
      [0.212, -0.496, 1.504],
    ],
    0.041,
  )
  const gasp = ball(head, ink, 0, -0.475, 1.525, 0.146, 0.154, 0.057)
  const tongue = ball(head, 0xf05863, 0, -0.456, 1.548, 0.109, 0.143, 0.044)
  batch(skin)

  const drop = group(head, 1.328, 0.83, 1.177)
  ball(drop, 0x42cfff, 0, 0, 0, 0.166, 0.248, 0.143)
  ball(drop, shine, -0.052, 0.055, 0.13, 0.046)
  const actor=animateRig({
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
  })
  actor.appearance=(look={})=>{
    const coat=look.outfit==='outfit_rose'?0xd36983:look.outfit==='outfit_moon'?0x6886c7:shirt
    for(const mesh of [chest,scarf,lapel,...arms.flatMap(a=>[a.sleeve,a.forearm])])mesh.material.color.set(coat)
    headwear.visible=['accessory_crown','accessory_halo'].includes(look.accessory)
    crown.visible=look.accessory==='accessory_crown'
    halo.visible=look.accessory==='accessory_halo'
    crownGems.forEach(gem=>gem.visible=crown.visible)
  }
  actor.appearance({})
  return actor
}
