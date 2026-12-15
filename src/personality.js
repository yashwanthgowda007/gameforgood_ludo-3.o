import { index, safe, allies } from './rules.js'

export const emotes = [
  ['Wave', '👋', 'wave'],
  ['Laugh', '😂', 'laugh'],
  ['Taunt', '😜', 'taunt'],
  ['Applause', '👏', 'clap'],
  ['Mind-Blown', '🤯', 'mind'],
  ['Sweat-Drop', '😅', 'sweat'],
]

// Only a legal move on the shared track can threaten a piece.
// Check the attacker's remaining distance before they enter their own lane.
export function tension(pieces, rules) {
  return pieces.map((row, p) => {
    const home = row.findIndex((v) => v >= 50 && v < 56)
    if (home !== -1) return home
    return row.findIndex((step) => {
      if (step < 0 || step > 50 || safe(index(p, step))) return false
      return pieces.some(
        (opponents, q) =>
          !allies({ rules }, p, q) &&
          opponents.some((v) => {
            if (v < 0 || v >= 50) return false
            const distance = (index(p, step) - index(q, v) + 52) % 52
            return distance >= 1 && distance <= 6 && v + distance <= 50
          }),
      )
    })
  })
}

export function cues(state) {
  const { phase, turn, face, event } = state
  if (phase === 'won')
    return state.pieces.map((_, p) => [p, allies(state, p, turn) ? 'victory' : 'applaud'])
  if (phase === 'skip') return [[turn, 'miss']]
  if (phase === 'choose' && face === 6)
    return state.pieces.map((_, p) => [p, p === turn ? 'six' : 'surprise'])
  if (phase === 'moving') {
    if (event.hits.length)
        return [
          [turn, event.bounty ? 'victory' : 'capture'],
        ...Array.from(new Set(event.hits.map(([p]) => p)), (p) => [p, 'caught']),
      ]
    if (event.to === 56) return [[turn, 'finish']]
  }
  return []
}

export const idleNames = ['shift', 'tap', 'glance', 'drum', 'fold', 'rest']
export const smooth = (value) => {
  const k = Math.min(1, Math.max(0, value))
  return k * k * (3 - 2 * k)
}
export function keys(u, points) {
  for (let i = 1; i < points.length; i++) {
    const [t0, a] = points[i - 1],
      [t1, b] = points[i]
    if (u <= t1) return a + (b - a) * smooth((u - t0) / (t1 - t0))
  }
  return points.at(-1)[1]
}
export function idleAt(t, p) {
  const phase = t * [0.229, 0.197, 0.218, 0.255][p] + [0.12, 2.15, 4.04, 1.22][p]
  const cycle = Math.floor(phase)
  const u = phase - cycle
  return {
    name: idleNames[cycle % idleNames.length],
    u,
    strength: keys(u, [
      [0, 0],
      [0.17, 1],
      [0.8, 1],
      [1, 0],
    ]),
    glance: (p + 1 + (Math.floor(cycle / idleNames.length) % 3)) % 4,
  }
}
