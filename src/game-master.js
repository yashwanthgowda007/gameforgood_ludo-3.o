import { coords, safe, track } from './track.js'

const events = [
  { title: 'Capture Echo', color: 0xff705b },
  { title: 'Crown Lights', color: 0xffd36b },
  { title: 'Star Parade', color: 0x65e6e9 },
]
const stars = track.filter((_, i) => safe(i))

export function boardEventContext(state, move, quietMoves) {
  const home = state.pieces[move.p].filter(step => step === 56).length
  return [
    Math.min(1, move.hits.length),
    Math.max(0, (move.to - 50) / 6),
    Math.min(1, home / Math.max(1, state.pieces[move.p].length - 1)),
    Math.min(1, quietMoves / 4),
  ]
}

export async function selectBoardEvent(features, signal) {
  const [capture, lane, pressure] = features
  const fallback = capture ? 0 : lane > 0.6 || pressure >= 0.67 ? 1 : 2
  try {
    const reply = await fetch('/api/game-master', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ features }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(1600)]),
    })
    if (reply.ok) {
      const { event, device } = await reply.json()
      if (Number.isInteger(event) && events[event] && /^(CPU|GPU|NPU)(\.\d+)?$/.test(device))
        return { id: event, source: 'OpenVINO · ' + device }
    }
  } catch {
    // Offline play and startup use the local event selector.
  }
  return { id: fallback, source: 'Local rules' }
}

export function describeBoardEvent(selection, move) {
  const { id, source } = selection
  const points = id === 0 ? [coords(move.p, move.i, move.to)] :
    id === 1 ? [51, 52, 53, 54, 55, 56].map(step => coords(move.p, move.i, step)) : stars
  return { ...events[id], source, points }
}
