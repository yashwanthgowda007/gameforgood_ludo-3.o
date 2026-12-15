import { roll } from './dice.js'

export const names = ['Pip', 'Milo', 'Sunny', 'Luna']
export const colors = ['#ff4949', '#27c684', '#ffbc16', '#398fff']
import { finishStep, index, safe } from './track.js'
import { activeBoardEvent, directorColors, finishDirectorTurn } from './director-rules.js'
export * from './track.js'
export const formats = {
  classic: 'Classic · 4 players',
  duel: 'Classic · 1v1',
  blitz: 'Blitz · 2 pawns',
  blitzDuel: 'Blitz · 1v1',
  teams: 'Team Up · 2v2',
}
export const phrases = [
  'Good luck!',
  'Nice move!',
  'So close!',
  'Your turn!',
  'Great teamwork!',
  'Good game!',
]
const isBlitz = (format) => format === 'blitz' || format === 'blitzDuel'
export const seatsFor = (format) => (['duel', 'blitzDuel'].includes(format) ? [0, 2] : [0, 1, 2, 3])
export const joinOrder = (format) => (format === 'teams' ? [0, 2, 1, 3] : seatsFor(format))
export const allies = (s, p, q) => p === q || (s.rules?.format === 'teams' && p % 2 === q % 2)
export function gameRules(rules = {}) {
  return {
    format:
      typeof rules.format === 'string' && Object.hasOwn(formats, rules.format)
        ? rules.format
        : 'classic',
    difficulty: ['easy', 'normal', 'expert'].includes(rules.difficulty) ? rules.difficulty : 'normal',
    threeSixes: rules.threeSixes !== false,
    seconds: rules.seconds === 15 ? 15 : 20,
    captureBonus: rules.captureBonus !== false,
    ...(rules.director === true ? { director: true } : {}),
  }
}
export function fresh(rules = {}, activeSeats) {
  const settings = gameRules(rules)
  const active = activeSeats ?? seatsFor(settings.format)
  return {
    rules: settings,
    pieces: names.map((_, p) =>
      !active.includes(p) ? [] : isBlitz(settings.format) ? [0, -1] : [-1, -1, -1, -1],
    ),
    turn: Math.min(...active),
    phase: 'roll',
    face: null,
    seq: 0,
    sixes: 0,
    finishOrder: [],
    matchStats: names.map(() => ({ rolls: 0, captures: 0 })),
  }
}
export function destination(step, face) {
  if (!Number.isInteger(face) || face < 1 || face > 6) return null
  if (step < 0) return face === 6 ? 0 : null
  return step < finishStep && step + face <= finishStep ? step + face : null
}
export const forfeited = (s) => s.rules?.threeSixes !== false && s.sixes >= 3
export function legal(s) {
  if (s.phase === 'won' || forfeited(s)) return []
  return s.pieces[s.turn].flatMap((v, i) => destination(v, s.face) === null ? [] : [i])
}
export const finished = (row) => row.length > 0 && row.every((step) => step === finishStep)
export function canPlay(s, action) {
  if (action?.type === 'roll') return s.phase === 'roll' && s.pieces[s.turn].some((v) => v < finishStep)
  return action?.type === 'move' && s.phase === 'choose' && legal(s).includes(action.i)
}

export function movePlan(s, i) {
  const from = s.pieces[s.turn][i]
  const landing = destination(from, s.face)
  if (landing === null) throw new RangeError('This pawn cannot move that distance.')
  const active = activeBoardEvent(s)
  let to = landing
  if (landing <= 50 && active?.tile === index(s.turn, landing)) {
    if (active.type === 'STORM_HAZARD' && !safe(active.tile) && landing >= 3) to -= 3
    if (active.type === 'TURBO_BOOST' && landing + 3 < finishStep) to += 3
  }
  const hits = victims(s, to)
  const bounty = active?.type === 'BOUNTY_RING' && hits.some(([p, j]) => p === active.p && j === active.i)
  const hopMs = from < 0 ? 340 : hits.length ? 108 : 154
  const impactMs = (landing - from + Math.abs(to - landing)) * hopMs
  const returnMs = hits.length ? 430 : 0
  const completesSeat = to === finishStep && s.pieces[s.turn].every((v, j) => j === i || v === finishStep)
  const settleMs = completesSeat ? 0 : to === finishStep ? 280 : 85
  return {
    p: s.turn,
    i,
    from,
    to,
    ...(landing !== to ? { via: landing } : {}),
    ...(bounty ? { bounty: true } : {}),
    hits,
    hopMs,
    impactMs,
    returnMs,
    duration: impactMs + returnMs + settleMs,
  }
}

export function soleLegalMove(s) {
  if (s.phase !== 'choose') return null
  const choices = legal(s)
  return choices.length === 1 ? choices[0] : null
}
function victims(s, to) {
  const pos = index(s.turn, to)
  const active = activeBoardEvent(s)
  if (to > 50 || safe(pos) || (active?.type === 'SAFE_SHIELD' && active.tile === pos)) return []
  return s.pieces.flatMap((pieces, p) =>
    allies(s, p, s.turn)
      ? []
      : pieces.flatMap((v, i) => (v >= 0 && v <= 50 && index(p, v) === pos ? [[p, i]] : [])),
  )
}
export function botMove(s, difficulty = s.rules?.difficulty) {
  const choices = legal(s)
  if (choices.length < 2) return choices[0] ?? null
  try {
    const choice = preferredMove(s, choices, difficulty)
    if (choices.includes(choice)) return choice
  } catch {
    // A strategy failure must leave the referee's legal choices usable.
  }
  return choices[0]
}
function preferredMove(s, choices, difficulty) {
  if (difficulty === 'easy') return choices[Math.floor(Math.random() * choices.length)]
  function danger(step) {
    if (step < 0 || step > 50 || safe(index(s.turn, step))) return 0
    let risk = 0
    s.pieces.forEach((row, p) => {
      if (allies(s, p, s.turn)) return
      for (const other of row) {
        const gap = (index(s.turn, step) - index(p, other) + 52) % 52
        if (other >= 0 && gap >= 1 && gap <= 6 && other + gap <= 50) risk += 1
      }
    })
    return risk * (12 + step * 0.72)
  }
  const score = (i) => {
    const { from: v, to, hits, bounty } = movePlan(s, i)
    return (
      (to === 56 ? 120 : 0) +
      hits.length * 100 + (bounty ? 35 : 0) +
      (v < 0 ? 45 : 0) +
      (to <= 50 && safe(index(s.turn, to)) ? 20 : 0) +
      to * 0.35 +
      (difficulty === 'expert' ? danger(v) - danger(to) + (to > 50 ? 40 : 0) : Math.random() * 6)
    )
  }
  return choices.map((i) => [i, score(i)]).sort((a, b) => b[1] - a[1])[0][0]
}
function endTurn(s, again) {
  if (s.directorBonus && forfeited(s)) s.directorBonus = 0
  if (!again && s.directorBonus > 0 && !finished(s.pieces[s.turn])) {
    s.directorBonus--
    again = true
  }
  finishDirectorTurn(s, !again)
  if (!again) {
    s.turn = [1, 2, 3, 4].map((offset) => (s.turn + offset) % 4)
      .find((p) => s.pieces[p].some((v) => v < finishStep))
    s.sixes = 0
  }
  s.phase = 'roll'
  s.event = null
}
// In Classic the last remaining seat is placed automatically. Other formats
// end on the winning player's (or winning partnership's) final landing.
function completeSeat(s, p) {
  if (!s.finishOrder.includes(p)) s.finishOrder.push(p)
  let winner = p
  if (s.rules.format === 'teams') {
    if (!finished(s.pieces[(p + 2) % 4])) return false
  } else if (s.rules.format === 'classic') {
    const remaining = s.pieces.flatMap((row, seat) => row.length && !finished(row) ? [seat] : [])
    if (remaining.length > 1) return false
    s.finishOrder.push(...remaining)
    winner = s.finishOrder[0]
  }
  s.turn = winner
  s.phase = 'won'
  s.event = null
  delete s.boardEvent
  delete s.directorBonus
  return true
}

export function standings(s) {
  const active = s.pieces.flatMap((row, p) => row.length ? [p] : [])
  if (s.rules.format === 'teams')
    return active.map((p) => ({ p, rank: allies(s, s.turn, p) ? 1 : 2 }))
      .sort((a, b) => a.rank - b.rank)
  if (s.rules.format === 'classic' && s.finishOrder.length === active.length)
    return s.finishOrder.map((p, i) => ({ p, rank: i + 1 }))
  // Only the winner has earned a place in a first-to-finish race.
  return [s.turn, ...active.filter((p) => p !== s.turn)].map((p, i) => ({
    p, rank: i === 0 ? 1 : active.length === 2 ? 2 : null,
  }))
}
export function advance(state, action, roller = roll) {
  if (action?.type !== 'tick' && !canPlay(state, action)) return state
  const s = structuredClone(state)
  s.seq++
  const p = s.turn
  if (s.phase === 'roll' && action.type === 'roll') {
    const { face, ...event } = roller(p, action.input, s.pieces)
    s.face = face
    if (s.matchStats) s.matchStats[p].rolls++
    s.sixes = face === 6 ? s.sixes + 1 : 0
    s.phase = 'throw'
    s.event = { ...event, p }
  } else if (action.type === 'tick' && ['roll', 'choose'].includes(s.phase) && !s.pieces[p].some((v) => v < finishStep)) {
    if (!finished(s.pieces[p]) || !completeSeat(s, p)) endTurn(s, false)
  } else if (action.type === 'tick' && (s.phase === 'throw' || (s.phase === 'choose' && !legal(s).length))) {
    // Publish the exact settled transform to clients that missed the replay.
    const settled = state.event?.frames?.at(-1) ?? state.event?.settled
    if (settled) s.lastDie = settled
    s.event = { p, settled }
    if (!legal(s).length) {
      s.phase = 'skip'
      s.event.duration = 1000
      s.event.pace = 1
    } else s.phase = 'choose'
  } else if (s.phase === 'choose' && action.type === 'move') {
    const move = movePlan(s, action.i)
    if (s.rules.director && move.hits.length) {
      s.directorCaptures = [...move.hits.map(([q]) => ({
        by: directorColors[p], victim: directorColors[q], tile_index: index(p, move.to),
      })), ...(s.directorCaptures ?? [])].slice(0, 4)
    }
    if (move.bounty) {
      s.directorBonus = (s.directorBonus ?? 0) + 1
      delete s.boardEvent
    }
    if (s.matchStats) s.matchStats[p].captures += move.hits.length
    for (const [other, j] of move.hits) s.pieces[other][j] = -1
    s.pieces[p][move.i] = move.to
    s.phase = 'moving'
    s.event = move
  } else if (s.phase === 'moving' && action.type === 'tick') {
    const done = finished(s.pieces[p])
    if (done) s.directorBonus = 0
    if (!done || !completeSeat(s, p))
      endTurn(
        s,
        !done &&
          (s.face === 6 ||
            (s.event.hits.length && s.rules?.captureBonus !== false) ||
            s.event.to === 56),
      )
  } else if (s.phase === 'skip' && action.type === 'tick') {
    endTurn(s, false)
  } else return state
  if (isBlitz(s.rules?.format) && ['throw', 'moving'].includes(s.phase))
    s.event.pace = s.phase === 'throw' ? 1.65 : 1.35
  return s
}
export function decisionAction(s, difficulty = s.rules?.difficulty) {
  if (s.phase === 'roll') return { type: canPlay(s, { type: 'roll' }) ? 'roll' : 'tick' }
  if (s.phase === 'choose') {
    const i = botMove(s, difficulty)
    return i === null ? { type: 'tick' } : { type: 'move', i }
  }
}
/** @returns {[number, {type: string, i?: number}] | undefined} */
export function automatic(s, isBot) {
  if (['moving', 'skip', 'throw'].includes(s.phase))
    return [s.event.duration / (s.event.pace ?? (isBot ? 1.45 : 1)), { type: 'tick' }]
  if (isBot && s.phase === 'roll') return [isBlitz(s.rules?.format) ? 190 : 375, decisionAction(s)]
  if (isBot && s.phase === 'choose') return [isBlitz(s.rules?.format) ? 150 : 310, decisionAction(s)]
}
