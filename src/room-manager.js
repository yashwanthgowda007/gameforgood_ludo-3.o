import * as T from 'three'
import { batch, cyl, group, light, mesh, shadow, texture } from './art.js'
import { random } from './dice.js'
import { roomBounds } from './room-bounds.js'

export const themes = ['Classic Game Room', 'Royal Heritage Lounge', 'Neon Gaming Studio', 'Cozy Café Room']
const aliases = {
  'Sunset Rooftop': 0, 'Amber Lounge': 0, Woodland: 0, 'Timber Library': 0,
  'Royal Marble Courtyard': 1, 'Royal Marble Hall': 1,
  'Cyber Neon Studio': 2, 'Cozy Café': 3,
}

export function roomSkinIndex(saved) {
  const current = themes.indexOf(saved)
  return current >= 0 ? current : Object.hasOwn(aliases, saved) ? aliases[saved] : 0
}

const skins = [
  { wall: 0x714533, panel: 0x473029, trim: 0xb67d51, floor: 0x815233, fabric: 0x783845, lamp: 0xffd995, rim: 0xffd5ad, fill: 1.19, shade: 0xfff0d5 },
  { wall: 0x542538, panel: 0x252945, trim: 0xc08f46, floor: 0xa19ba5, fabric: 0x492842, lamp: 0xffcc81, rim: 0xc1cfff, fill: 1.06, shade: 0xffe7d1 },
  { wall: 0x21263d, panel: 0x111629, trim: 0x34435c, floor: 0x252639, fabric: 0x29314c, lamp: 0x75eaff, rim: 0x9fe7ff, fill: 1.10, shade: 0xe3edff },
  { wall: 0xdbc1a1, panel: 0x9f644c, trim: 0x755139, floor: 0x88664a, fabric: 0x3e6158, lamp: 0xffd39b, rim: 0xffdcc1, fill: 1.23, shade: 0xfff2d7 },
]
const unitBox = new T.BoxGeometry(1, 1, 1)
function block(parent, color, x, y, z, width, height, depth) {
  const piece = mesh(parent, unitBox, color, x, y, z)
  piece.scale.set(width, height, depth)
  return piece
}

let marble
function marbleMaterial() {
  if (marble) return marble
  const map = texture(256, (ctx, size) => {
    const rng = random(626)
    ctx.fillStyle = '#e4d9d0'
    ctx.fillRect(0, 0, size, size)
    for (let i = -4; i < 13; i++) {
      const x = i * 27 + rng() * 20
      ctx.strokeStyle = i % 3 ? '#84787c55' : '#8f777d77'
      ctx.lineWidth = 0.5 + rng() * 1.4
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.bezierCurveTo(x - 44, 84, x + 71, 163, x + 65, size)
      ctx.stroke()
    }
  })
  marble = new T.MeshStandardMaterial({ map, roughness: .56 })
  return marble
}

function wallDecor(wall, skin, id, half) {
  const lamp = light(skin.lamp)
  const rose = light(0xd648e6)
  const panelY = 6.8
  for (let x = -half + 4; x <= half - 4; x += 8) {
    block(wall, skin.panel, x, 1.48, .06, 7.7, 2.65, .12)
    if (id === 0) {
      for (let n = -3; n <= 3; n++)
        block(wall, skin.trim, x + n * 1.09, 6.25, .1, .085, 6.6, .12)
      block(wall, skin.trim, x, panelY, .18, 4.5, 3.5, .14)
      block(wall, 0x38292a, x, panelY, .28, 4.17, 3.17, .09)
      block(wall, 0xd7a666, x - .45, panelY, .35, 1.35, 1.38, .045).rotation.z = .37
      block(wall, 0x675465, x + 1, panelY + .25, .35, .73, 1.45, .045)
    } else if (id === 1) {
      block(wall, skin.trim, x, panelY, .09, 5.72, 6.23, .11)
      block(wall, skin.panel, x, panelY, .16, 5.43, 5.93, .12)
      cyl(wall, skin.trim, x, 5.88, .3, .21, 1.14, .21, 10)
      cyl(wall, lamp, x, 6.63, .42, .54, .84, .34, 12)
    } else if (id === 2) {
      block(wall, skin.panel, x, panelY, .18, 5.2, 4.7, .3).rotation.z = Math.PI / 4
      block(wall, skin.trim, x, panelY, .37, 3.1, 3.1, .12).rotation.z = Math.PI / 4
      block(wall, lamp, x, 3.08, .28, 7.9, .05, .055)
      block(wall, rose, x, 10.54, .27, 7.9, .06, .05)
    } else {
      block(wall, skin.trim, x, panelY, .15, 5.4, 5.25, .28)
      block(wall, light(0xffe1b1), x, panelY, .33, 4.98, 4.82, .09)
      for (const dx of [-.83, .83]) block(wall, skin.trim, x + dx, panelY, .41, .10, 4.82, .11)
      block(wall, skin.trim, x, panelY - .73, .41, 4.98, .12, .11)
      block(wall, skin.trim, x, panelY - 2.63, .47, 5.65, .18, .69)
    }
  }
  if (id === 3) {
    const bricks = [0xad775d, 0xbe8666, 0x9d6350, 0xc79273]
    for (let row = 0; row < 4; row++)
      for (let x = -half + 1 + row % 2; x < half - 1; x += 2)
        block(wall, bricks[(row + Math.floor(x / 2) + 32) % 4], x, .55 + row * .48, .14, 1.93, .43, .12)
  }
}

function enclosure(scene, skin, id) {
  const { width, depth, floor, ceiling } = roomBounds
  const height = ceiling - floor
  for (let side = 0; side < 4; side++) {
    const angle = side * Math.PI / 2
    const half = side % 2 ? depth : width
    const distance = side % 2 ? width : depth
    const wall = group(scene, -Math.sin(angle) * distance, floor, -Math.cos(angle) * distance)
    wall.rotation.y = angle
    block(wall, skin.wall, 0, height / 2, -.28, half * 2, height, .56)
    for (const y of [.18, 2.98, 11.4, height - .28]) block(wall, skin.trim, 0, y, .08, half * 2, .13, .17)
    wallDecor(wall, skin, id, half)
    batch(wall)
  }
  block(scene, skin.panel, 0, ceiling + .26, 0, width * 2, .52, depth * 2)
  for (let x = -width + 4; x < width; x += 8) block(scene, skin.trim, x, ceiling - .15, 0, .16, .3, depth * 2)
}

function roomFloor(g, skin, id) {
  const { width, depth, floor } = roomBounds
  block(g, skin.floor, 0, floor - .22, 0, width * 2, .44, depth * 2)
  if (id === 1) {
    for (let x = -26; x <= 26; x += 4)
      for (let z = -26; z <= 26; z += 4)
        block(g, ((x + z) / 4) % 2 ? marbleMaterial() : 0x948998, x, floor + .01, z, 3.97, .02, 3.97)
  } else if (id === 2) {
    const line = light(0x287789)
    for (let n = -24; n <= 24; n += 4) {
      block(g, line, n, floor + .018, 0, .035, .014, depth * 2)
      block(g, skin.trim, 0, floor + .012, n, width * 2, .014, .04)
    }
  } else {
    const wood = [skin.floor, id === 0 ? 0x916141 : 0x977356, id === 0 ? 0x744a33 : 0x795b45]
    for (let row = 0; row < 56; row++)
      for (let i = 0; i < 7; i++)
        block(g, wood[(row * 7 + i * 5) % 3], -24 + i * 8, floor + .01, -27.5 + row, 7.96, .02, .97)
  }
  if (id !== 2) {
    block(g, skin.trim, 0, floor + .028, 0, 26, .016, 25.5)
    block(g, skin.fabric, 0, floor + .04, 0, 25.62, .022, 25.12)
    for (const side of [-1, 1]) {
      block(g, skin.trim, side * 12.2, floor + .055, 0, .09, .013, 24.3)
      block(g, skin.trim, 0, floor + .055, side * 11.9, 24.4, .013, .09)
    }
  }
  shadow(g, 0, floor + .073, 0, 25, 24)
}

function furnishings(g, skin, id) {
  const { floor, ceiling } = roomBounds
  for (const side of [-1, 1]) {
    const sofa = group(g, side * 17, floor, -3)
    sofa.rotation.y = -side * Math.PI / 2
    block(sofa, skin.panel, 0, .47, 0, 10.7, .92, 2.9)
    block(sofa, skin.fabric, 0, 1.45, -.99, 10.6, 1.57, .7)
    for (const x of [-3.48, 0, 3.48])
      block(sofa, skin.fabric, x, 1.04, .38, 3.42, .5, 1.94)
    for (const x of [-5.15, 5.15])
      block(sofa, skin.trim, x, 1.3, 0, .36, .88, 2.8)
    shadow(g, side * 17, floor + .075, -3, 5, 12)
    const table = group(g, side * 15, floor, 5)
    cyl(table, skin.panel, 0, .74, 0, .24, 1.48, .19, 10)
    cyl(table, skin.trim, 0, 1.48, 0, 1.25, .14, 1.25, 12)
    cyl(table, light(skin.lamp), 0, 2.02, 0, .37, .64, .23, 10)
    if (id === 0 || id === 3) {
      const shelf = group(g, side * 15, floor, -19)
      block(shelf, skin.panel, 0, 1.9, -.16, 5, 3.8, .35)
      for (const y of [.9, 1.9, 2.9]) {
        block(shelf, skin.trim, 0, y, .12, 5, .13, .92)
        for (let j = 0; j < 9; j++)
          block(shelf, [skin.fabric, skin.panel, skin.trim][j % 3], -2.1 + j * .51, y + .34, .32, .28, .49, .42)
      }
    }
  }
  const hangs = id === 3 ? [[-11, -7], [11, -7], [0, 6]] : [[0, 0]]
  for (const [x, z] of hangs) {
    const height = id === 3 ? 11 : 16.5
    block(g, skin.trim, x, (ceiling + height) / 2, z, .09, ceiling - height, .09)
    const pendant = group(g, x, height, z)
    if (id === 3) {
      cyl(pendant, skin.trim, 0, .1, 0, .17, .29, .17, 10)
      cyl(pendant, light(skin.lamp), 0, -.22, 0, .2, .42, .18, 12)
    } else {
      cyl(pendant, skin.trim, 0, 0, 0, .69, .44, .3, 14)
      cyl(pendant, light(skin.lamp), 0, -.22, 0, .59, .055, .59, 14)
    }
  }
}

function makeRoom(id) {
  const room = new T.Scene()
  room.name = themes[id]
  const skin = skins[id]
  const props = group(room)
  enclosure(room, skin, id)
  roomFloor(props, skin, id)
  furnishings(props, skin, id)
  batch(props)
  room.add(new T.HemisphereLight(id === 2 ? 0xa9b9ff : 0xfff1da, skin.panel, 2.05))
  const roomKey = new T.DirectionalLight(skin.shade, 1.45)
  roomKey.position.set(-9, 21, 12)
  room.add(roomKey)
  return room
}

export function createRoomManager(saved) {
  const rooms = new Map()
  let index = roomSkinIndex(saved)
  return {
    get index() { return index },
    select(id, persist = true) {
      if (!themes[id]) return
      index = id
      if (persist) localStorage.arena = themes[id]
    },
    get lighting() { return skins[index] },
    get room() {
      if (!rooms.has(index)) rooms.set(index, makeRoom(index))
      return rooms.get(index)
    },
    preload() {
      themes.forEach((_, id) => {
        if (!rooms.has(id)) rooms.set(id, makeRoom(id))
      })
    },
  }
}
