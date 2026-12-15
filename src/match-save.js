import { allies, destination, finished, fresh, index, lastTrackStep, legal, safe, seatsFor } from './rules.js'
import { boardEventTitles } from './director-rules.js'

export function activeRoster(value) {
  return Array.isArray(value) && value.length >= 2 && value.length <= 4 &&
    value.every((p) => Number.isInteger(p) && p >= 0 && p < 4) &&
    new Set(value).size === value.length ? value : undefined
}

const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max
const positive = (value) => Number.isFinite(value) && value > 0
const validFace = (face) => integer(face, 1, 6)
const validFrame = (frame) => Array.isArray(frame) && frame.length === 7 && frame.every(Number.isFinite) &&
  Math.abs(Math.hypot(...frame.slice(3)) - 1) < 0.002

function validEvent(s) {
  const e = s.event
  if (s.phase === 'roll') return s.face === null || validFace(s.face)
  if (!validFace(s.face)) return false
  if (e?.settled !== undefined && !validFrame(e.settled)) return false
  if (s.phase === 'choose') return legal(s).length > 0
  if (!e || e.p !== s.turn || !positive(e.duration) || (e.pace !== undefined && !positive(e.pace)))
    return false
  if (s.phase === 'skip') return legal(s).length === 0
  if (s.phase === 'throw')
    return e.duration <= 5000 && Array.isArray(e.frames) && e.frames.length >= 2 && e.frames.length <= 271 &&
      e.frames.every(validFrame) &&
      Array.isArray(e.bounces) && e.bounces.every((bounce) => integer(bounce, 0, e.frames.length - 1))

  const landing = destination(e.from, s.face)
  const validLanding = e.via === undefined ? e.to === landing :
    s.rules.director === true && integer(e.via, 0, 50) && e.via === landing && Math.abs(e.to - e.via) === 3 && e.to < 56
  return integer(e.i, 0, s.pieces[s.turn].length - 1) && integer(e.from, -1, 55) &&
    integer(e.to, 0, 56) && validLanding && s.pieces[s.turn][e.i] === e.to &&
    positive(e.hopMs) && positive(e.impactMs) && Number.isFinite(e.returnMs) && e.returnMs >= 0 &&
    Array.isArray(e.hits) && e.hits.every((hit) =>
      Array.isArray(hit) && integer(hit[0], 0, 3) && !allies(s, s.turn, hit[0]) &&
      e.to <= lastTrackStep && !safe(index(s.turn, e.to)) &&
      integer(hit[1], 0, s.pieces[hit[0]].length - 1) && s.pieces[hit[0]][hit[1]] === -1)
}

export function parseMatchSave(serialized) {
  try {
    const saved = JSON.parse(serialized || 'null')
    if (saved?.version !== 1) return null
    const { state: s, count } = saved
    const activeSeats = activeRoster(saved.activeSeats)
    if (saved.activeSeats !== undefined && !activeSeats) return null
    if (!s?.rules || !Array.isArray(s.pieces) || s.pieces.length !== 4 ||
        !integer(count, 1, activeSeats?.length ?? seatsFor(s.rules.format).length) ||
        !integer(s.turn, 0, 3) || !Number.isSafeInteger(s.seq) || s.seq < 0 ||
        !Number.isSafeInteger(s.sixes) || s.sixes < 0 ||
        !['roll', 'choose', 'throw', 'moving', 'skip'].includes(s.phase))
      return null
    const empty = fresh(s.rules, activeSeats)
    const event = s.boardEvent
    if (event && (s.rules.director !== true || !Object.hasOwn(boardEventTitles, event.type) ||
        !integer(event.p, 0, 3) || !integer(event.i, 0, 3) ||
        !integer(event.tile, 0, 51) || !integer(event.remaining, 1, 8))) return null
    if (s.directorBonus !== undefined && !integer(s.directorBonus, 0, 4)) return null
    if (s.directorTurns !== undefined && !integer(s.directorTurns, 0, 1_000_000)) return null
    if (s.directorCaptures !== undefined && (!Array.isArray(s.directorCaptures) ||
        s.directorCaptures.length > 4 || !s.directorCaptures.every(capture =>
          capture && ['Red', 'Green', 'Yellow', 'Blue'].includes(capture.by) &&
          ['Red', 'Green', 'Yellow', 'Blue'].includes(capture.victim) && capture.by !== capture.victim &&
          integer(capture.tile_index, 0, 51)))) return null
    // Older saves held the settled transform only during selection and skips.
    if (s.lastDie === undefined && ['choose', 'skip'].includes(s.phase)) s.lastDie = s.event?.settled
    if (s.lastDie !== undefined && !validFrame(s.lastDie)) return null
    if (s.rules.format !== empty.rules.format || !empty.pieces[s.turn].length ||
        !s.pieces.every((row, p) => Array.isArray(row) && row.length === empty.pieces[p].length &&
          row.every((v) => integer(v, -1, 56))) ||
        (s.phase !== 'moving' && s.pieces[s.turn].every((v) => v === 56)) || !validEvent(s))
      return null
    const active = s.pieces.flatMap((row, p) => row.length ? [p] : [])
    if (active.length !== seatsFor(s.rules.format).length && s.rules.format !== 'classic') return null
    // The moving pawn is already at its logical destination. Its place is
    // awarded by the landing tick, including when that tick follows a resume.
    const landed = active.filter((p) => finished(s.pieces[p]) && !(p === s.turn && s.phase === 'moving'))
    if (s.finishOrder === undefined) s.finishOrder = landed
    if (!Array.isArray(s.finishOrder) || s.finishOrder.length !== landed.length ||
        new Set(s.finishOrder).size !== landed.length || !s.finishOrder.every((p) => landed.includes(p)))
      return null
    if (s.rules.format === 'teams' ? landed.some((p) => landed.includes((p + 2) % 4)) :
        s.rules.format === 'classic' ? landed.length >= active.length - 1 : landed.length > 0)
      return null
    if (s.matchStats != null && (!Array.isArray(s.matchStats) || s.matchStats.length !== 4 ||
        !s.matchStats.every((v) => v && ['rolls', 'captures'].every((k) => Number.isSafeInteger(v[k]) && v[k] >= 0))))
      return null
    const roster = saved.players
    if (roster && (!Array.isArray(roster) || roster.length !== 4 || roster.some((p) => typeof p?.bot !== 'boolean') ||
        roster.filter((p, seat) => !p.bot && empty.pieces[seat].length).length !== count ||
        roster.some((p, seat) => !p.bot && !empty.pieces[seat].length)))
      return null
    return {
      ...saved,
      log: Array.isArray(saved.log) ? saved.log.filter((v) =>
        v && integer(v.p, 0, 3) && typeof v.name === 'string' && typeof v.detail === 'string').slice(0, 100) : [],
      matchId: typeof saved.matchId === 'string' && saved.matchId.length <= 120 ? saved.matchId || undefined : undefined,
      databaseMatchId: typeof saved.databaseMatchId === 'string' &&
        /^[0-9a-f-]{36}$/i.test(saved.databaseMatchId) ? saved.databaseMatchId : undefined,
      matchStartedAt: Number.isSafeInteger(saved.matchStartedAt) && saved.matchStartedAt > 0 &&
        saved.matchStartedAt <= Date.now() ? saved.matchStartedAt : undefined,
    }
  } catch {
    return null
  }
}
