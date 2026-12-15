import { activateBoardEvent, boardEventTitles, directorColors, directorSnapshot } from './director-rules.js'
import { index } from './track.js'

export const DIRECTOR_TIMEOUT_MS = 2500

export async function requestDirector(snapshot, signal, matchId) {
  if (import.meta.env.MODE === 'pages') return null
  try {
    const query = matchId ? '?match_id=' + encodeURIComponent(matchId) : ''
    const response = await fetch('/api/ludo-director' + query, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
      signal: AbortSignal.any([signal, AbortSignal.timeout(DIRECTOR_TIMEOUT_MS)]),
    })
    if (!response.ok) return null
    const event = await response.json()
    if (!event || (event.event_type !== 'NONE' && !Object.hasOwn(boardEventTitles, event.event_type)) ||
        !['NPU', 'GPU', 'CPU'].includes(event.intel_device) ||
        !Number.isInteger(event.inference_ms) || event.inference_ms < 0 ||
        event.inference_ms > DIRECTOR_TIMEOUT_MS || typeof event.headline !== 'string' ||
        typeof event.commentary !== 'string' || typeof event.ai_reasoning !== 'string') return null
    return { event, device: response.headers.get('X-Ludo-Device-Label') === 'iGPU' &&
        event.intel_device === 'GPU' ? 'iGPU' : event.intel_device, latency: event.inference_ms }
  } catch {
    return null
  }
}

export function localDirector(s) {
  const { leader, trailing_player, players, current_turn, recent_captures } = directorSnapshot(s)
  const latestVictim = recent_captures[0]?.victim
  const choices = []
  for (const player of players) {
    const color = player.color
    const seat = directorColors.indexOf(color)
    const track = player.token_positions.filter(step => step >= 0 && step <= 50)
    if (!track.length) continue
    const front = Math.max(...track)
    const tile = index(seat, front)
    const add = (event_type, target_tile_index, headline, commentary, ai_reasoning, priority) => {
      const proposal = { event_type, target_player: color, target_tile_index, headline, commentary, ai_reasoning,
        duration_turns: 2 }
      if (activateBoardEvent(s, proposal)) choices.push({ proposal, priority })
    }
    if (color === leader)
      add('BOUNTY_RING', tile, 'Claim the Bounty Ring', `${color}’s front pawn on tile ${tile} is marked for a bounty.`,
        `${color} leads, and a capture of this pawn earns an extra roll.`, 3)
    for (const step of new Set(track)) {
      const occupied = index(seat, step)
      add('SAFE_SHIELD', occupied, 'Raise the Safe Shield', `${color} gains temporary cover on tile ${occupied}.`,
        `A rival can reach this occupied tile within six spaces.`, color === latestVictim ? 6 : 2)
    }
    for (let n = 1; n <= Math.min(3, 50 - front); n++) {
      const ahead = index(seat, front + n)
      if (color === trailing_player)
        add('TURBO_BOOST', ahead, 'Fuel the Comeback', `A speed pad lights up ${n} spaces ahead of ${color} on tile ${ahead}.`,
          `${color} trails and can reach the speed pad from their front pawn.`, 5)
      if (color === leader)
        add('STORM_HAZARD', ahead, 'Storm on the Track', `Lightning strikes tile ${ahead}, ${n} spaces ahead of ${color}.`,
          `The leader and a rival can both reach this shared tile.`, 4)
    }
  }
  const types = ['TURBO_BOOST', 'STORM_HAZARD', 'BOUNTY_RING', 'SAFE_SHIELD']
  const featured = types[Math.floor(current_turn / 4) % types.length]
  const score = option => option.priority + (option.proposal.event_type === featured ? 2 : 0)
  return choices.sort((a, b) => score(b) - score(a))[0]?.proposal ?? null
}
