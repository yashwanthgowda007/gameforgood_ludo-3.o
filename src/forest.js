import * as T from 'three'
import {
  group,
  ball,
  box,
  cyl,
  pi,
  light,
  texture,
  radial,
  shadow,
  curve,
  batch,
  mesh,
} from './art.js'
import { random } from './dice.js'

const glowMat = new T.SpriteMaterial({
  map: radial,
  color: 0xff9622,
  blending: T.AdditiveBlending,
  transparent: true,
  opacity: 0.63,
  depthWrite: false,
})
function glow(g, x, y, z, size) {
  const sprite = new T.Sprite(glowMat)
  sprite.scale.setScalar(size)
  sprite.position.set(x, y, z)
  g.add(sprite)
}
const lamp = light(0xffed92),
  wire = 0x241723
function lantern(g, x, z) {
  const l = group(g, x, -2.58, z)
  const dark = 0x502533
  cyl(l, 0x6f3425, 0, 0.61, 0, 1.123, 1.35, 0.989, 12)
  cyl(l, 0xc67949, 0, 1.3, 0, 1.03, 0.159, 1.03, 12)
  box(l, dark, 0, 1.58, 0, 1.406, 0.29, 1.406)
  box(l, lamp, 0, 2.272, 0, 1.113, 1.19, 1.113)
  for (const a of [-0.546, 0.546])
    for (const b of [-0.546, 0.546]) box(l, dark, a, 2.212, b, 0.13, 1.316, 0.13, 0.035)
  box(l, dark, 0, 2.845, 0, 1.39, 0.156, 1.39)
  cyl(l, 0x57293c, 0, 3.159, 0, 1.186, 0.577, 0.429, 4).rotation.y = pi / 4
  ball(l, 0xcd6a37, 0, 3.551, 0, 0.18)
  glow(l, 0, 2.46, 0.9, 5.541)
  const fire = new T.PointLight(0xff8022, 38, 8.5)
  fire.position.set(0.244, 2.5, 1.251)
  l.add(fire)
}
export function forest() {
  const scene = new T.Scene(),
    rng = random(531)
  const range = (lo, hi) => lo + (hi - lo) * rng()
  const pick = (arr) => arr[Math.floor(rng() * arr.length)]
  const g = group(scene)
  scene.background = new T.Color(0x102538)
  scene.fog = new T.FogExp2(0x102149, 0.01)
  const ground = new T.MeshStandardMaterial({
    map: texture(1024, (c, s) => {
      c.fillStyle = '#186155'
      c.fillRect(0, 0, s, s)
      for (let i = 0; i < 25000; i++) {
        c.fillStyle = pick(['#3aa75325', '#121e4b31', '#1e475230', '#97ad3b26'])
        c.beginPath()
        c.arc(rng() * s, rng() * s, range(1, 14), 0, pi * 2)
        c.fill()
      }
    }),
  })
  mesh(g, new T.PlaneGeometry(75, 75), ground, 0, -2.63, 0).rotation.x = -pi / 2
  shadow(g, 0, -2.615, 1, 30, 30)
  shadow(g, 0, -2.607, 1, 23, 26)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) shadow(g, sx * 10.895, -2.601, sz * 5.31, 7, 7)
  }
  const greens = [0x196052, 0x136d63, 0x267854, 0x249052, 0x194759, 0x238378]
  const low = new T.SphereGeometry(1, 9, 7)
  function tuft(c, x, y, z, w, h, d, rx = 0, rz = 0) {
    const m = mesh(g, low, c, x, y, z)
    m.scale.set(w, h, d)
    m.rotation.set(rx, 0, rz)
    return m
  }
  function plant(x, z, h) {
    shadow(g, x, -2.59, z, 2 * h)
    const s = range(0.77, 1.3) * h
    for (let j = 0; j < 10; j++) {
      const t = j * 2.4,
        u = Math.cos(t),
        v = Math.sin(t)
      const leaf = tuft(
        pick(greens),
        x + u * s * 0.364,
        -2.49 + s * 0.27,
        z + v * s * 0.364,
        s * 0.197,
        s * range(0.54, 0.84),
        s * 0.2,
      )
      leaf.rotation.set(0, t, 0)
      leaf.rotation.order = 'YXZ'
      leaf.rotation.y = -t
      leaf.rotation.z = -range(0.51, 1.37)
    }
  }
  for (let i = 0; i < 680; i++) {
    const x = range(-26, 26),
      z = range(-24, 17)
    if (
      (Math.abs(x) < 14 && Math.abs(z) < 10) ||
      (Math.abs(Math.abs(x) - 8.35) < 2.54 && Math.abs(z + 11.91) < 2.56)
    )
      continue
    const s = range(1.14, 2.865),
      y = range(-3.22, -1.894)
    tuft(pick(greens), x, y, z, s, s * 0.823, s)
    for (let j = 0; j < 7; j++)
      tuft(
        pick(greens),
        x + range(-0.637, 0.637) * s,
        y + s * 0.602,
        z + range(-0.48, 0.48) * s,
        0.32,
        range(0.19, 0.448),
        0.48,
        rng(),
        rng(),
      )
    if (i % 6 === 0) plant(x, z, s)
  }
  for (let i = 0; i < 100; i++) {
    const x = range(-27, 27),
      z = range(-26, 18)
    if (Math.abs(x) < 19 && z > -16 && z < 15) continue
    const s = range(0.76, 2.07)
    tuft(0x1e564f, x, 8, z, s * 2.44, s * 1.89, s * 2.29)
    cyl(g, pick([0x311c31, 0x372134, 0x41212d]), x, 3, z, s, 11.4, s * 0.71, 11)
    cyl(g, 0x382339, x, -1.8, z, s * 1.52, 2, s * 0.943, 10)
  }
  for (let i = 0; i < 210; i++) {
    const x = range(-17, 17),
      z = range(-13, 12)
    if (Math.abs(x) < 9 && Math.abs(z) < 9) continue
    if (i % 4 === 0) plant(x, z, range(0.543, 1.26))
    else tuft(pick([0x63984a, 0x6abb72, 0x61748b, 0x314d53]), x, -2.57, z, 0.21, 0.154, 0.32, 0, 0.35)
  }
  for (let i = 0; i < 69; i++) {
    const x = range(-20, 20),
      z = range(-14, 13)
    if (Math.abs(x) < 10 && Math.abs(z) < 9) continue
    const c = pick([0xf397b4, 0xffbf45, 0xffefd0, 0xa086ed])
    for (let j = 0; j < 5; j++) {
      const a = j * pi * 0.4
      tuft(c, x + Math.cos(a) * 0.149, -2.075, z + Math.sin(a) * 0.128, 0.118, 0.139, 0.131)
    }
    tuft(0xffb820, x, -1.953, z, 0.112, 0.102, 0.111)
  }
  for (const sx of [-1, 1]) {
    lantern(g, 15.072 * sx, 0.026)
    lantern(g, 8.349 * sx, -11.91)
    lantern(g, 12.85 * sx, 10.617)
    for (const [x, z] of [
      [13, -0.94],
      [10.21, 1.59],
      [9, -10.456],
      [14.622, -8.12],
      [8.84, 9.81],
      [15.313, 6.23],
    ]) {
      plant(x * sx, z, 1.622)
      plant((x + 0.92) * sx, z + 0.396, 0.931)
      for (let j = 0; j < 3; j++) {
        const l = group(g, (x + range(-1.873, -0.13)) * sx, -2.55, z + range(-0.35, 0.61))
        l.scale.setScalar(range(0.466, 1.05))
        l.rotation.z = range(-0.39, 0.39)
        cyl(l, 0xffcb8f, 0, 0.36, 0, 0.217, 0.73, 0.14, 10)
        ball(l, 0xf44624, 0, 0.752, 0, 0.567, 0.461, 0.567)
        for (let i = 0; i < 5; i++)
          ball(l, 0xffefbc, 0.339 * Math.sin(i * 1.257), 1.088, 0.339 * Math.cos(i * 1.257), 0.095)
      }
    }
  }
  for (let lane = 0; lane < 5; lane++) {
    const points = []
    for (let j = 0; j <= 10; j++) {
      const x = -27.5 + lane * 11 + j * 1.1,
        y = 2.09 + Math.pow(j - 5, 2) * 0.075,
        z = -9.67
      points.push([x, y, z])
      ball(g, lamp, x, y - 0.235, z, j % 2 ? 0.089 : 0.156)
      cyl(g, wire, x, y - 0.079, z, 0.049, 0.183)
      glow(g, x, y - 0.217, z + 0.121, 1.473)
    }
    curve(g, wire, points, 0.046)
  }
  batch(g)
  const ambient = new T.HemisphereLight(0xa7ccff, 0xff8554, 1.08)
  scene.add(ambient)
  const moon = new T.DirectionalLight(0xb7cdff, 1.43)
  moon.position.set(-5, 7, -8)
  scene.add(moon)
  return scene
}

export function fireflies(scene) {
  const rng = random(4874)
  const stars = Array.from({ length: 90 }, () => {
    const x = (rng() > 0.5 ? -1 : 1) * (8.86 + rng() * 11),
      z = rng() * 24 - 12
    const fly = group(scene, x, 0, z)
    const r = 0.026 + rng() * 0.044
    ball(fly, lamp, 0, 0, 0, r).castShadow = false
    glow(fly, 0, 0, 0, r * 14)
    return fly
  })
  return (t) =>
    stars.forEach((fly, i) => {
      fly.position.y = -0.66 + Math.sin(i * 2 + t * 0.67) * 1.25
      fly.scale.setScalar(0.53 + 0.47 * Math.sin(t * 1.782 + i * 36))
    })
}
