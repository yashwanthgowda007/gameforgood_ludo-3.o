import { index, lastTrackStep, safe } from './track.js'

export const directorColors = ['Red', 'Green', 'Yellow', 'Blue']
export const boardEventTitles = {
  BOUNTY_RING: 'Bounty Ring',
  STORM_HAZARD: 'Storm Hazard',
  TURBO_BOOST: 'Turbo Boost',
  SAFE_SHIELD: 'Safe Shield',
}

export function directorSnapshot(s) {
  const players = s.pieces.flatMap((row, p) => row.length ? [{
    color: directorColors[p], token_positions: row, home_count: row.filter(v => v === -1).length,
    finished_count: row.filter(v => v === 56).length,
  }] : [])
  const progress = player => player.token_positions.reduce((sum, step) => sum + step + 1, 0)
  const sorted = [...players].sort((a, b) => progress(b) - progress(a))
  return {
    players,
    current_turn: s.directorTurns ?? 0,
    recent_captures: s.directorCaptures ?? [],
    leader: progress(sorted[0]) > progress(sorted.at(-1)) ? sorted[0].color : null,
    trailing_player: progress(sorted[0]) > progress(sorted.at(-1)) ? sorted.at(-1).color : null,
  }
}

export function activateBoardEvent(s, proposal) {
  if (!s.rules.director || s.phase !== 'roll' || activeBoardEvent(s) || !Object.hasOwn(boardEventTitles, proposal?.event_type))
    return null
  const type = proposal.event_type
  const p = directorColors.indexOf(proposal.target_player)
  const row = s.pieces[p]
  if (!row?.some(step => step < 56)) return null
  const front = Math.max(...row.filter(step => step >= 0 && step <= lastTrackStep))
  const i = row.indexOf(front)
  if (i < 0) return null
  const tile = proposal.target_tile_index
  const validTile = Number.isInteger(tile) && tile >= 0 && tile < 52
  const distance = validTile ? (tile - index(p, front) + 52) % 52 : -1
  const { leader, trailing_player } = directorSnapshot(s)
  const rivalCanReach = () => s.pieces.some((tokens, seat) =>
    seat !== p && !(s.rules.format === 'teams' && seat % 2 === p % 2) &&
    tokens.some(step => step >= 0 && step <= lastTrackStep &&
      (tile - index(seat, step) + 52) % 52 <= Math.min(6, lastTrackStep - step)))
  if (type === 'BOUNTY_RING' && (leader !== directorColors[p] || distance !== 0)) return null
  if (type === 'STORM_HAZARD' && (leader !== directorColors[p] || distance < 1 || distance > 6 ||
      front + distance > lastTrackStep || safe(tile) || !rivalCanReach())) return null
  if (type === 'TURBO_BOOST' && (trailing_player !== directorColors[p] || distance < 1 || distance > 6 ||
      front + distance > lastTrackStep)) return null
  if (type === 'SAFE_SHIELD' && (!validTile || safe(tile) || !rivalCanReach() ||
    !row.some(step => step >= 0 && step <= lastTrackStep && index(p, step) === tile))) return null
  const duration = Math.max(1, Math.min(3, Number.isInteger(proposal.duration_turns) ? proposal.duration_turns : 2))
  const remaining = type === 'SAFE_SHIELD' ? 2 * s.pieces.filter(tokens => tokens.some(v => v < 56)).length :
    type === 'BOUNTY_RING' ? Math.max(2, duration) : duration
  return { type, p, i, tile, remaining }
}

export function activeBoardEvent(s) {
  const e = s.rules?.director ? s.boardEvent : null
  if (!e || e.remaining <= 0 || s.phase === 'won') return null
  if (e.type === 'BOUNTY_RING') {
    const step = s.pieces[e.p]?.[e.i]
    if (!(step >= 0 && step <= lastTrackStep)) return null
    return { ...e, tile: index(e.p, step) }
  }
  return e
}

export function finishDirectorTurn(s, passed) {
  if (!s.rules.director) return
  s.directorTurns = (s.directorTurns ?? 0) + 1
  if (s.boardEvent && (s.boardEvent.type !== 'SAFE_SHIELD' || passed)) s.boardEvent.remaining--
  if (!activeBoardEvent(s)) delete s.boardEvent
}
