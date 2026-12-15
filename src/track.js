export const rotate = ([x, z], n) => (n ? rotate([-z, x], n - 1) : [x, z])
/** @type {Array<[number, number]>} */
const quarter = [
  [-1, 6],
  [-1, 5],
  [-1, 4],
  [-1, 3],
  [-1, 2],
  [-2, 1],
  [-3, 1],
  [-4, 1],
  [-5, 1],
  [-6, 1],
  [-7, 1],
  [-7, 0],
  [-7, -1],
]
export const track = Array.from({ length: 52 }, (_, i) => rotate(quarter[i % 13], Math.floor(i / 13)))
export const lastTrackStep = track.length - 2
export const finishStep = lastTrackStep + 6
export const safe = (i) => [0, 8].includes(i % 13)
export const index = (p, step) => (step + 13 * p) % 52
export function coords(p, i, step) {
  if (step < 0) return rotate([-4.5 + (i % 2 ? 1.14 : -1.14), 4.5 + (i > 1 ? 1.14 : -1.14)], p)
  if (step <= lastTrackStep) return track[index(p, step)]
  if (step === finishStep) return rotate([-0.645 + i * 0.43, 1.16], p)
  return rotate([0, finishStep + 1 - step], p)
}

// Shared visual and collision positions for stacked pieces.
export function placements(rows) {
  const groups = new Map()
  const places = rows.map((row, p) =>
    row.map((step, i) => {
      const [x, z] = coords(p, i, step)
      const spot = {
        x,
        z,
        base:
          step < 0 ? 0.445 : step === 56 ? 0.303 : step <= 50 && safe(index(p, step)) ? 0.152 : 0.083,
        scale: step === 56 ? 0.405 : step < 0 ? 1.227 : 0.936,
      }
      if (step >= 0 && step < 56) {
        const key = x + ',' + z
        if (!groups.has(key)) groups.set(key, [])
        // A pawn always sorts from the same direction as its own home pedestal.
        const [col, row] = rotate([-1.5 + (i % 2), 0.5 + Math.floor(i / 2)], p)
        groups.get(key).push({ spot, col, row })
      }
      return spot
    }),
  )
  for (const stack of groups.values()) {
    if (stack.length === 1) continue
    // Compact empty slots while preserving row and column order as pawns join or leave.
    const lines = new Map()
    for (const slot of stack.sort((a, b) => a.row - b.row || a.col - b.col)) {
      if (!lines.has(slot.row)) lines.set(slot.row, [])
      lines.get(slot.row).push(slot.spot)
    }
    const packed = [...lines.values()]
    const spacing = 0.94 / Math.max(packed.length, ...packed.map((line) => line.length))
    packed.forEach((line, row) => {
      line.forEach((spot, col) => {
        spot.x += spacing * (col - (line.length - 1) / 2)
        spot.z += spacing * (row - (packed.length - 1) / 2)
        spot.scale = spacing
      })
    })
  }
  return places
}
