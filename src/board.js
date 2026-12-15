import * as T from 'three'
import {
  group,
  ball,
  box,
  ring,
  cyl,
  pi,
  gold,
  texture,
  shadow,
  batch,
  mesh,
  radial,
  decal,
} from './art.js'
import { track, colors } from './rules.js'
import { faceAxes, size, rail, railHeight, podium } from './dice.js'
const ivory = 0xffedce
const dark = ['#a81529', '#007653', '#c56b04', '#1649ae']
const vivid = ['#ff383a', '#0ac475', '#ffbb0a', '#2483ff']
export const wood = new T.MeshStandardMaterial({
  map: texture(1024, (c, n) => {
    c.fillStyle = '#ad542c'
    c.fillRect(0, 0, n, n)
    for (let i = 0; i < 1000; i++) {
      c.beginPath()
      const x = Math.random() * n,
        y = Math.random() * n
      c.moveTo(x, y)
      c.bezierCurveTo(x + 45, y + 2, x + 100, y - 7, x + 250, y)
      c.lineWidth = Math.random() * 4
      c.strokeStyle = Math.random() > 0.5 ? '#59241931' : '#ffaf6325'
      c.stroke()
    }
  }),
})
export function makeBoard(scene) {
  const base = group(scene)
  for (const x of [-6.7, 6.7])
    for (const z of [-6.7, 6.7]) {
      cyl(base, 0x512637, x, -1.98, z, 0.82, 2, 0.72)
      cyl(base, gold, x, -2.15, z, 0.84, 0.18)
    }
  box(base, 0x451b21, 0, -1.17, 0, 16.18, 0.57, 16.18, 0.28)
  box(base, wood, 0, -0.86, 0, 16.44, 0.73, 16.44, 0.32)
  box(base, gold, 0, -0.67, 0, 16.49, 0.095, 16.49, 0.045)
  box(base, 0x60252a, 0, -0.54, 0, 16.55, 0.19, 16.55, 0.09)
  box(base, wood, 0, -0.35, 0, 16.65, 0.39, 16.65, 0.19, 4)
  box(base, gold, 0, -0.174, 0, 15.51, 0.14, 15.51, 0.07)
  box(base, 0x713229, 0, -0.15, 0, 15.31, 0.13, 15.31, 0.064)
  box(base, 0x76442d, 0, -0.144, 0, 15, 0.12, 15, 0.055)
  const star = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const a = (pi * i) / 5,
      r = i % 2 ? 0.185 : 0.395
    star[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r)
  }
  star.closePath()
  const emblem = new T.ExtrudeGeometry(star, {
    depth: 0.038,
    bevelThickness: 0.021,
    bevelSize: 0.021,
    bevelSegments: 3,
  })
  const shine = new T.MeshStandardMaterial({
    color: 0xffbf32,
    metalness: 0.48,
    roughness: 0.26,
    emissive: 0xffad22,
  })
  const victoryLight = new T.SpotLight(0xffd493, 0, 34, pi / 5, 0.72, 1.4)
  victoryLight.position.set(0, 13, 0)
  victoryLight.target.position.set(0, 0, 0)
  victoryLight.castShadow = false
  scene.add(victoryLight, victoryLight.target)
  const crownLight = new T.PointLight(0xffb95a, 0, 8, 1.8)
  crownLight.position.set(0, 2.4, 0)
  scene.add(crownLight)
  const channels = [],
    lights = []
  const lightBand = new T.MeshBasicMaterial({ color: 0xffed9a })
  const leather = new T.MeshStandardMaterial({ color: 0x692f30, roughness: 0.82 })
  for (let p = 0; p < 4; p++) {
    const home = group(base)
    home.rotation.y = (-p * pi) / 2
    const col = vivid[p]
    const glow = new T.MeshStandardMaterial({ color: 0xfff9ce, emissive: col })
    channels.push(glow)
    box(home, wood, 0, 0.12, rail + 0.32, 16.34, 0.54, 0.72, 0.13)
    box(home, gold, 0, 0.38, rail + 0.32, 16.13, 0.105, 0.7, 0.05)
    box(home, leather, 0, railHeight - 0.11, rail + 0.32, 15.37, 0.22, 0.64, 0.108, 4)
    box(home, lightBand, 0, 0.445, rail + 0.015, 15.3, 0.036, 0.036, 0.014)
    box(home, gold, -7.91, 0.28, 7.91, 0.769, 0.668, 0.769, 0.128)
    cyl(home, 0x703722, -7.91, 0.622, 7.91, 0.213, 0.067, 0.192, 8)
    ball(home, gold, -7.91, 0.673, 7.91, 0.132, 0.061, 0.132)
    for (let j = 0; j < 13; j++) {
      const [x, z] = track[13 * p + j]
      box(base, j === 0 ? col : ivory, x, -0.07, z, 0.945, 0.18, 0.945, 0.067)
      if (j === 8 || j === 0) {
        mesh(base, emblem, 0x884521, x, 0.044, z).rotation.x = -pi / 2
        mesh(base, emblem, shine, x, 0.091, z).rotation.x = -pi / 2
      }
    }
    for (let j = 2; j <= 6; j++) {
      box(home, col, 0, -0.057, j, 0.945, 0.161, 0.945, 0.075)
      for (const d of [-1, 1]) {
        box(home, glow, d * 0.409, 0.034, j, 0.036, 0.029, 0.71, 0.012)
        box(home, glow, d * 0.117, 0.033, j, 0.295, 0.025, 0.065, 0.01).rotation.y = -d * 0.59
      }
    }
    box(home, dark[p], -4.5, -0.04, 4.5, 5.97, 0.18, 5.97, 0.09)
    box(home, col, -4.5, 0.026, 4.5, 5.91, 0.19, 5.91, 0.095)
    box(home, dark[p], -4.5, 0.116, 4.5, 4.85, 0.09, 4.85, 0.045)
    box(home, ivory, -4.5, 0.156, 4.5, 4.74, 0.14, 4.74, 0.07)
    for (let i = 0; i < 4; i++) {
      const x = -4.5 + (i % 2 ? 1.14 : -1.14),
        z = 4.5 + (i > 1 ? 1.14 : -1.14)
      cyl(home, dark[p], x, 0.298, z, 0.961, 0.155)
      cyl(home, col, x, 0.39, z, 0.88, 0.091)
      ring(home, gold, x, 0.36, z, 0.918, 0.046)
      ring(home, glow, x, 0.439, z, 0.784, 0.053)
      ring(home, glow, x, 0.438, z, 0.615, 0.023)
    }
    const lamps = []
    lights.push(lamps)
    for (let i = 0; i < 4; i++) {
      const mat = new T.MeshStandardMaterial({ color: dark[p], emissive: col, emissiveIntensity: 0 })
      lamps.push(mat)
      cyl(home, gold, -0.645 + i * 0.43, 0.135, 1.16, 0.212, 0.248)
      cyl(home, mat, -0.645 + i * 0.43, 0.27, 1.16, 0.178, 0.049)
      ring(home, mat, -0.645 + i * 0.43, 0.188, 1.16, 0.214, 0.029)
    }
    const shape = new T.Shape()
    shape.moveTo(-1.47, -1.48)
    shape.lineTo(1.47, -1.48)
    shape.lineTo(0, 0)
    mesh(home, new T.ShapeGeometry(shape), col, 0, 0.002, 0).rotation.x = -pi / 2
    cyl(home, gold, -7.91, -0.135, 7.91, 0.164, 0.065, 0.14, 12)
    ball(home, 0xffdf83, -7.91, -0.096, 7.91, 0.091, 0.036, 0.091)
    for (const x of [-6.98, -2.02])
      for (const z of [2.02, 6.98]) ball(home, colors[p], x, 0.119, z, 0.106, 0.029, 0.106)
  }
  cyl(base, 0x552831, 0, 0.21, 0, podium, 0.42)
  ring(base, gold, 0, 0.355, 0, 0.83, 0.066)
  const halo = new T.MeshStandardMaterial({ color: 0xffc253, emissive: 0xffab19 })
  ring(base, halo, 0, 0.172, 0, 0.845, 0.052)
  cyl(base, gold, 0, 0.663, 0, 0.517, 0.48, 0.63)
  ring(base, 0xffe380, 0, 0.498, 0, 0.542, 0.069)
  cyl(base, 0x9d2037, 0, 0.923, 0, 0.57, 0.089)
  for (let i = 0; i < 8; i++) {
    const tip = group(base)
    tip.rotation.y = (i * pi) / 4
    cyl(tip, gold, 0, 1.07, 0.59, 0.292, 0.529, 0.046, 5).rotation.x = 0.22
    ball(tip, halo, 0, 1.354, 0.654, 0.099)
    ball(tip, vivid[i % 4], 0, 0.724, 0.593, 0.093)
  }

  batch(base)
  const palette={
    classic:{color:0xffbf32,light:0xffab19},
    board_moon:{color:0x91c9ff,light:0x74aaff},
    board_aurora:{color:0xcbb0ff,light:0x9f73ff},
  }
  const setPalette=id=>{
    const style=palette[id]||palette.classic
    shine.color.set(style.color);shine.emissive.set(style.light)
    halo.color.set(style.color);halo.emissive.set(style.light)
    victoryLight.color.set(style.color);crownLight.color.set(style.light)
  }
  setPalette('classic')
  let endgame = 0
  const illuminate=(t, pieces, arriving, focus = false) => {
    endgame += ((focus ? 1 : 0) - endgame) * (1 - Math.exp(-Math.min(0.08, 1 / 60) * 1.35))
    shine.emissiveIntensity = 0.36 + 0.29 * Math.sin(t * 2.6) + endgame * 0.48
    victoryLight.intensity = endgame * 23
    crownLight.intensity = endgame * 5.2
    let total = 0
    channels.forEach((mat, p) => {
      mat.emissiveIntensity = 0.56 + 0.22 * Math.sin(t * 2 + p)
      lights[p].forEach((lamp, i) => {
        const on = pieces[p][i] === 56 && !(arriving?.p === p && arriving.i === i)
        lamp.emissiveIntensity = on ? 2.5 : 0.09
        if (on) total++
      })
    })
    halo.emissiveIntensity = 0.26 + total * 0.31
  }
  illuminate.setPalette=setPalette
  illuminate.resetFocus = () => { endgame = 0 }
  return illuminate
}
export function pawn(scene, p) {
  const root = group(scene),
    piece = group(root)
  const mat = new T.MeshStandardMaterial({ color: vivid[p], metalness: 0.08, roughness: 0.21 })
  const under = shadow(root, 0, 0.012, 0, 1.48)
  const neon = new T.MeshStandardMaterial({
    color: colors[p],
    emissive: colors[p],
    emissiveIntensity: 1.6,
  })
  decal(
    piece,
    new T.MeshBasicMaterial({
      map: radial,
      color: colors[p],
      transparent: true,
      opacity: 0.47,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    0,
    0.018,
    0,
    1.55,
  )
  cyl(piece, dark[p], 0, 0.085, 0, 0.424, 0.14, 0.424)
  ball(piece, mat, 0, 0.174, 0, 0.446, 0.181, 0.446)
  ring(piece, neon, 0, 0.115, 0, 0.422, 0.035)
  cyl(piece, mat, 0, 0.43, 0, 0.375, 0.525, 0.182)
  ring(piece, gold, 0, 0.256, 0, 0.367, 0.044)
  ring(piece, gold, 0, 0.618, 0, 0.234, 0.051)
  ball(piece, mat, 0, 0.956, 0, 0.426, 0.426, 0.426)
  const highlight = ring(root, new T.MeshBasicMaterial({ color: 0xfffa96 }), 0, 0.11, 0, 0.55, 0.055)
  highlight.visible = false
  return { root, piece, highlight, under }
}
export function makeDie(scene) {
  const die = group(scene)
  const shell=box(
    die,
    new T.MeshStandardMaterial({ color: 0xfff8de, roughness: 0.33 }),
    0,
    0,
    0,
    size,
    size,
    size,
    0.235,
    5,
  )
  const skins={
    ivory:shell.material,
    dice_wood:new T.MeshStandardMaterial({map:wood.map,color:0xfff3d6,roughness:.63}),
    dice_crystal:new T.MeshPhysicalMaterial({color:0xa5eaff,roughness:.18,metalness:.08,clearcoat:.92,clearcoatRoughness:.08}),
    dice_neon:new T.MeshStandardMaterial({color:0x47f1e9,emissive:0x0ac8cf,emissiveIntensity:.65,roughness:.25}),
    dice_gold:new T.MeshStandardMaterial({color:0xffcf68,metalness:.78,roughness:.23}),
  }
  const trails={ivory:0xfff3c1,dice_wood:0xffc07b,dice_crystal:0x8ddaff,dice_neon:0x39fff2,dice_gold:0xffd365}
  die.userData.setSkin=id=>{
    const skin=Object.hasOwn(skins,id)?id:'ivory'
    shell.material=skins[skin]
    die.userData.trail=trails[skin]
  }
  die.userData.setSkin('ivory')
  const dots = [
    [[0, 0]],
    [
      [-1, 1],
      [1, -1],
    ],
    [
      [-1, 1],
      [0, 0],
      [1, -1],
    ],
    [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ],
    [
      [-1, 1],
      [1, 1],
      [0, 0],
      [-1, -1],
      [1, -1],
    ],
    [-1, 1].flatMap((x) => [-1, 0, 1].map((y) => [x, y])),
  ]
  faceAxes.forEach((axis, i) => {
    const face = group(die)
    face.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...axis))
    for (const [x, z] of dots[i])
      ball(
        face,
        i === 0 ? 0xe9272f : 0x1b1530,
        x * 0.318,
        size / 2 - 0.005,
        z * 0.318,
        i === 0 ? 0.18 : 0.115,
        0.026,
        i === 0 ? 0.18 : 0.115,
      )
  })
  batch(die)
  return die
}
