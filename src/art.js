import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
const sphere = new T.SphereGeometry(1, 24, 16)
const shapes = new Map(),
  paints = new Map()
export const pi = Math.PI
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
export function paint(color) {
  if (color.isMaterial) return color
  if (!paints.has(color)) paints.set(color, new T.MeshStandardMaterial({ color, roughness: 0.63 }))
  return paints.get(color)
}
function geo(k, make) {
  if (!shapes.has(k)) shapes.set(k, make())
  return shapes.get(k)
}
export function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, paint(mat))
  m.castShadow = m.receiveShadow = true
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
export function ball(g, c, x, y, z, w, h = w, d = w) {
  const m = mesh(g, sphere, c, x, y, z)
  m.scale.set(w, h, d)
  return m
}
export function box(g, c, x, y, z, w, h, d, r = 0.08, n = 2) {
  const geom = geo([w, h, d, r, n].join(), () =>
    r ? new RoundedBoxGeometry(w, h, d, n, r) : new T.BoxGeometry(w, h, d),
  )
  return mesh(g, geom, c, x, y, z)
}
export function cyl(g, c, x, y, z, r, h, top = r, n = 40) {
  const geom = geo('c' + [top / r, n].join(), () => new T.CylinderGeometry(top / r, 1, 1, n))
  const m = mesh(g, geom, c, x, y, z)
  m.scale.set(r, h, r)
  return m
}
export function ring(g, c, x, y, z, r, tube) {
  const m = mesh(
    g,
    geo('r' + r + ',' + tube, () => new T.TorusGeometry(r, tube, 10, 48)),
    c,
    x,
    y,
    z,
  )
  m.rotation.x = pi / 2
  return m
}
export function curve(g, c, points, r) {
  const path = new T.CatmullRomCurve3(points.map((a) => new T.Vector3(...a)))
  return mesh(g, new T.TubeGeometry(path, 18, r, 8, false), c)
}
export function texture(size, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d'), size)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
const plane = new T.PlaneGeometry(1, 1)
export function decal(g, map, x, y, z, w, h = w) {
  const mat = map.isMaterial
    ? map
    : new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  const m = mesh(g, plane, mat, x, y, z)
  m.scale.set(w, h, 1)
  m.rotation.x = -pi / 2
  m.castShadow = m.receiveShadow = false
  return m
}
export const radial = texture(128, (ctx) => {
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [t, v] of [
    [0, 1],
    [0.36, 0.69],
    [0.68, 0.25],
    [1, 0],
  ])
    grad.addColorStop(t, 'rgba(255,255,255,' + v + ')')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
})
const dark = new T.MeshBasicMaterial({
  map: radial,
  color: 0x200e19,
  transparent: true,
  depthWrite: false,
  opacity: 0.69,
})
export const shadow = (g, x, y, z, w, h = w) => decal(g, dark, x, y, z, w, h)
export const gold = new T.MeshStandardMaterial({ color: 0xffba43, metalness: 0.23, roughness: 0.32 })
export const light = (c) => new T.MeshBasicMaterial({ color: c })
export function batch(root) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const batches = new Map()
  root.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh) return
    const mat = m.material
    const solid = mat.isMeshStandardMaterial && !mat.map && !mat.metalness && mat.roughness === 0.63
    const material = solid ? paint(0xffffff) : mat
    const k = m.geometry.id + '-' + material.id
    if (!batches.has(k)) batches.set(k, { geo: m.geometry, material, items: [] })
    batches.get(k).items.push(m)
  })
  for (const { geo, material, items } of batches.values()) {
    if (items.length < 2) continue
    const result = new T.InstancedMesh(geo, material, items.length)
    result.castShadow = items[0].castShadow
    result.receiveShadow = items[0].receiveShadow
    items.forEach((m, i) => {
      result.setMatrixAt(i, inverse.clone().multiply(m.matrixWorld))
      if (material !== m.material) result.setColorAt(i, m.material.color)
      m.removeFromParent()
    })
    root.add(result)
  }
}
