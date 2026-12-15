import './style.css'
import { createMatchSetupModal } from './match-setup-modal.js'
import { authService } from './auth-service.js'
import { backend } from './backend-api.js'
import { roomKeys, tableDice } from './profile-skins.js'
import { DiceReplayError } from './dice.js'
import { activeRoster, parseMatchSave } from './match-save.js'
import { appScreen, Screen } from './app-screen.js'
import { installThrow } from './controls.js'
import { activateBoardEvent, activeBoardEvent, directorSnapshot } from './director-rules.js'
import { localDirector, requestDirector } from './director-client.js'
import { directorHud } from './director-hud.js'
import {
  createElement,
  Users,
  MessageCircle,
  Volume2,
  VolumeX,
  Settings,
  Smile,
  ScrollText,
  Camera,
  CircleHelp,
  X,
  Menu,
} from 'lucide'
import { themes } from './room-manager.js'
import { stage } from './scene.js'
import { fresh, advance, automatic, canPlay, names, colors, legal, forfeited, soleLegalMove, standings } from './rules.js'
import { starters } from './starter-avatars.js'
import { formats, seatsFor, phrases, gameRules, joinOrder } from './rules.js'
import { voiceChat } from './voice.js'
import { cosmetics, snapshot as collection, buy, equip, beginMatch, recordMatch, appearance, restoreProfileDice } from './collection.js'
const icons = {
  Users,
  MessageCircle,
  Volume2,
  VolumeX,
  Settings,
  Smile,
  ScrollText,
  Camera,
  CircleHelp,
  X,
  Menu,
}
const $ = (sel) => document.querySelector(sel)
document
  .querySelectorAll('i[data-icon]')
  .forEach((i) => i.replaceWith(createElement(icons[i.getAttribute('data-icon')])))
const tags = colors.map((color) => {
  const el = document.createElement('div')
  el.className = 'tag'
  el.style.setProperty('--team', color)
  el.innerHTML = '<svg class="timer-ring" viewBox="0 0 210 48" aria-hidden="true"><rect class="timer-track" x="2" y="2" width="206" height="44" rx="22"></rect><rect class="timer-value" x="2" y="2" width="206" height="44" rx="22" pathLength="100"></rect></svg><b></b><strong></strong><small hidden></small><em></em>'
  $('#tags').append(el)
  return el
})
function face(n) {
  const points = [
    [0, 0],
    [-1, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, 0],
    [1, 0],
  ]
  $('.diceIcon').innerHTML =
    '<svg viewBox="-12 -12 24 24">' +
    [[0], [1, 2], [1, 0, 2], [1, 2, 3, 4], [0, 1, 2, 3, 4], [1, 2, 3, 4, 5, 6]][n - 1]
      .map(
        (j) =>
          '<circle r="2.27" cx="' +
          points[j][0] * 6.4 +
          '" cy="' +
          points[j][1] * 6.4 +
          '" fill="currentColor"/>',
      )
      .join('') +
    '</svg>'
}

import { io } from 'socket.io-client'
import { unlock, play, setTension, setMusic, setEffects } from './sound.js'
const scene = stage($('#scene'), tags, (i) => act({ type: 'move', i }), play, moveSelection, setTension)
const dialog = $('#dialog'),
  content = $('#content')
const socket = io({ autoConnect: false, timeout: 5000 })
const voice = voiceChat(socket, toast)
// Estimate server wall time from the shortest measured round trip.
let clockOffset = null,
  clockTimer,
  turnClockTimer
const clockSamples = new Set()
function sampleClock() {
  let best = Infinity
  const connection = socket.id
  for (const delay of [0, 240, 800]) {
    const timer = setTimeout(() => {
      clockSamples.delete(timer)
      if (!socket.connected || socket.id !== connection) return
      const sent = performance.now()
      socket.timeout(2400).emit('clock', (err, stamp) => {
        const end = performance.now()
        if (err || socket.id !== connection || !Number.isFinite(stamp) || end - sent >= best) return
        best = end - sent
        clockOffset = stamp - (sent + end) / 2
      })
    }, delay)
    clockSamples.add(timer)
  }
}
/**
 * @typedef {{name: string, bot: boolean, online?: boolean, voice?: boolean,
 *   reconnectUntil?: number, appearance?: ReturnType<typeof appearance>,
 *   stats?: {tier: string, rating: number, streak: number}}} TablePlayer
 */
/** @returns {TablePlayer[]} */
const defaultPlayers = (count, format) =>
  names.map((name, p) => ({
    name: count === 1 && p === 0 ? 'You' : name,
    bot: !joinOrder(format).slice(0, count).includes(p),
  }))
const localRules = () => gameRules({ threeSixes: localStorage.threeSixes !== 'off' })
function readSave() {
  try {
    return parseMatchSave(localStorage.getItem('ludoSave'))
  } catch {
    return null
  }
}
function saveMatch(force = false) {
  if (mode === 'online' || (!force && !state.seq)) return
  try {
    if (state.phase === 'won') localStorage.removeItem('ludoSave')
    else
      localStorage.ludoSave = JSON.stringify({
        version: 1,
        state,
        count: players.filter((v) => !v.bot).length,
        log,
        activeSeats: localSeats,
        players,
        matchId:localMatchId,
        databaseMatchId,
        matchStartedAt,
      })
  } catch {
    toast('Unable to save. Check browser storage.')
  }
}
let state = fresh(localRules()),
  players = defaultPlayers(1),
  seat = 0,
  room,
  timer,
  autoTimer,
  autoState,
  impactTimer,
  mode = 'solo',
  offlinePaused = false,
  localStarted = false,
  localMatchId,
  databaseMatchId,
  matchStartedAt,
  matchAccount,
  reportedMatch,
  localSeats,
  panel = '',
  log = [],
  pending
import { emotes } from './personality.js'
let resultsReady = false,
  showHome,
  submittedAction,
  lastLocalPlayer = 0
const controls = () => mode === 'local'
  ? !players[state.turn].bot
  : state.turn === seat && (mode !== 'online' || Boolean(room?.started && socket.connected && players[seat]?.online))
const text = (s) => String(s).replace(/[&<>"']/g, (ch) => '&#' + ch.charCodeAt(0) + ';')
const team = (p) => '<b style="--team:' + colors[p] + '"></b>'
const playerName = (p) => (mode === 'online' && p === seat ? 'You' : players[p].name)
let appearanceKey=''
function applyAppearance(force=false){
  const owned=collection()
  const looks=players.map(user=>appearance(
    mode==='online'?user.appearance:user.bot?null:owned.equipped))
  const key=JSON.stringify(looks)
  if(force||key!==appearanceKey){
    appearanceKey=key
    looks.forEach((look,p)=>scene.appearance(p,look))
    scene.cosmetics(mode==='online'?looks[seat]:owned.equipped)
  }
  scene.dieSkin(looks[state.turn]?.dice??'ivory')
}
function modal(name, title, body) {
  cancelThrow()
  scene.cancelOrbit()
  cancelAuto()
  panel = name
  if (appScreen.current === Screen.HOME && ['friends', 'connecting', 'queue', 'lobby', 'matchSetup'].includes(name))
    appScreen.go(Screen.SETUP)
  content.innerHTML = '<h2>' + title + '</h2>' + body
  wheelOpen(false)
  if (!dialog.open) dialog.showModal()
}
function cancelSearch() {
  if (!room && pending && (panel === 'queue' || panel === 'connecting')) {
    leave()
    sync(state, false)
  }
}
function close() {
  cancelSearch()
  panel = ''
  dialog.close()
  content.replaceChildren()
  if (offlinePaused) {
    offlinePaused = false
    if (mode !== 'online' && ['roll','choose'].includes(state.phase)) scheduleLocalTurn()
  }
  if (appScreen.current === Screen.SETUP) appScreen.go(Screen.HOME)
}
$('#close').onclick = close
dialog.addEventListener('close', () => {
  scheduleAuto()
  showPendingResults()
})
dialog.oncancel = (event) => {
  event.preventDefault()
  close()
}
dialog.onclick = (e) => {
  if (e.target !== dialog) return
  const b = dialog.getBoundingClientRect()
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close()
}
let toastTimer
function toast(message) {
  $('#toast').textContent = message
  $('#toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 2300)
}
function act(action, scheduledState) {
  if (!appScreen.playing) return
  if (scheduledState) {
    if (mode === 'online' || !localStarted || state !== scheduledState ||
        (action.type !== 'tick' && (offlinePaused || !players[state.turn].bot))) return
  } else if (dialog.open || submittedAction || !controls() || !canPlay(state, action)) return
  cancelAuto()
  if (mode === 'online') {
    const attempt = { matchId: room.matchId, seq: state.seq }
    submittedAction = attempt
    scene.setControls(false)
    updateStackChoices()
    clearInterval(turnClockTimer)
    updateClock()
    $('#roll').disabled = true
    socket.timeout(3000).emit('action', { ...action, ...attempt }, (error, reply) => {
      if (submittedAction !== attempt) return
      if (!error && reply?.ok) return
      submittedAction = null
      scene.aim(null)
      sync(state, false)
      if (error || reply?.retry) toast('The action could not finish. Try again if it is still your turn.')
    })
    return
  }
  clearTimeout(timer)
  let next
  try {
    next = advance(state, action)
  } catch (error) {
    if (!(error instanceof DiceReplayError)) throw error
    scene.aim(null)
    toast('The die did not settle. Try again.')
    sync(state, false)
    return
  }
  if (next !== state) sync(next)
}
let stackState
function updateStackChoices() {
  const group = $('#stack-choices')
  const choosing = state.phase === 'choose' && controls() && !submittedAction ? state : null
  if (choosing === stackState) return
  stackState = choosing
  const row = state.pieces[state.turn]
  const choices = choosing ? legal(state) : []
  const stacked = choices.filter((i) => row[i] >= 0 && choices.some((j) => j !== i && row[j] === row[i]))
  group.hidden = !stacked.length
  group.replaceChildren()
  for (const i of stacked) {
    const button = document.createElement('button')
    button.textContent = String(i + 1)
    button.setAttribute('aria-label', 'Move stacked pawn ' + (i + 1))
    button.title = 'Move pawn ' + (i + 1)
    button.onfocus = button.onpointerenter = () => scene.selectMove(i)
    button.onclick = () => {
      if (choosing === state) act({ type: 'move', i })
    }
    group.append(button)
  }
}
function entry(s, offset, pace) {
  let detail
  const e = s.event
  if (s.phase === 'skip')
    detail = forfeited(s)
      ? 'rolled three sixes and lost the turn'
      : 'rolled ' + s.face + ' with no legal moves'
  if (s.phase === 'moving') {
    const capturedPlayers = [...new Set(e.hits.map(([p]) => players[p].name))]
    detail =
      'rolled ' +
      s.face +
      ' and ' +
      (e.from < 0
        ? 'entered the track'
        : e.to === 56
          ? 'reached home'
          : e.hits.length
            ? 'captured ' +
              e.hits.length +
              (e.hits.length === 1 ? ' piece' : ' pieces') +
              ' from ' +
              capturedPlayers.join(', ')
            : 'moved ' + s.face + ' ' + (s.face === 1 ? 'square' : 'squares'))
  }
  if (s.phase === 'moving' && (e.hits.length || e.to === 56)) {
    const placing = s.rules.format === 'classic' && s.pieces[s.turn].every((v) => v === 56)
    const message = e.hits.length
      ? players[s.turn].name + ' captured ' + players[e.hits[0][0]].name + '!'
      : placing ? players[s.turn].name + ' finished ' + ordinals[s.finishOrder.length] + '!'
      : players[s.turn].name + ' reached home!'
    impactTimer = setTimeout(() => toast(message), Math.max(0, offset * 1000 + e.impactMs / pace))
  }
  if (detail) {
    if (log[0]?.seq === s.seq) return
    log.unshift({ seq: s.seq, p: s.turn, name: players[s.turn].name, detail })
    if (log.length > 100) log.pop()
    if (panel === 'history') historyPanel()
  }
}
function moveSelection(i) {
  if (state.phase !== 'choose' || !controls()) return
  $('#roll').disabled = i === null || Boolean(submittedAction)
  $('#roll').classList.toggle('waiting', $('#roll').disabled)
  $('#prompt').textContent = i === null ? 'Pick a piece' : 'Move piece ' + (i + 1)
  $('#roll').title = i === null ? 'Hover or tap a glowing piece to see its path' : 'Confirm this move'
}
function cancelAuto() {
  clearTimeout(autoTimer)
  autoState = null
}
function scheduleAuto() {
  if (
    localStorage.smartMove !== 'on' ||
    dialog.open ||
    !appScreen.playing ||
    !controls() || submittedAction ||
    (room && (!room.started || !socket.connected))
  )
    return cancelAuto()
  const i = soleLegalMove(state)
  if (i === null) return cancelAuto()
  if (autoState === state) return
  cancelAuto()
  const choosing = state
  autoState = choosing
  autoTimer = setTimeout(() => {
    if (state === choosing && appScreen.playing && !dialog.open && controls() && soleLegalMove(state) === i)
      act({ type: 'move', i })
  }, 480)
}
let boardEventRequest, directorProposal, lastDirectorTurn = 0
let baseTurns = [0, 0, 0, 0]
const directorDisplay = directorHud($('#director-hud'))
function clearBoardEvent() {
  boardEventRequest?.abort()
  boardEventRequest = directorProposal = null
  directorDisplay.reset()
}
function directorEvent(previous, next, newMatch) {
  if (newMatch) {
    clearBoardEvent()
    baseTurns = [0, 0, 0, 0]
    lastDirectorTurn = next.directorTurns ?? 0
  }
  if (!appScreen.playing || mode === 'online' || !next.rules.director || next.phase === 'won') {
    clearBoardEvent()
    return
  }
  directorDisplay.enable()
  if (next.phase !== 'roll') return
  applyDirectorProposal()
  if (newMatch || (next.directorTurns ?? 0) === (previous.directorTurns ?? 0)) return
  const p = previous.turn
  baseTurns[p] = next.pieces[p].every(step => step < 0) ? baseTurns[p] + 1 : 0
  const lead = (s, minimum) => {
    const counts = s.pieces.filter(row => row.length).map(row => row.filter(v => v >= minimum).length)
    return Math.max(...counts) - Math.min(...counts)
  }
  const drama = previous.phase === 'moving' && previous.event.hits.length ||
    [0, 56].some(minimum => lead(next, minimum) >= 2 && lead(previous, minimum) < 2) || baseTurns[p] === 4
  if (boardEventRequest || (!drama && next.directorTurns - lastDirectorTurn < 4)) return
  lastDirectorTurn = next.directorTurns
  const request = new AbortController()
  boardEventRequest = request
  requestDirector(directorSnapshot(next), request.signal, databaseMatchId).then(result => {
    if (boardEventRequest !== request) return
    directorDisplay.report(result)
    directorProposal = { result, turn: next.directorTurns }
    applyDirectorProposal()
  }).finally(() => {
    if (boardEventRequest === request) boardEventRequest = null
  })
}

function applyDirectorProposal() {
  if (!directorProposal || state.phase !== 'roll' || !appScreen.playing || mode === 'online') return
  const { result, turn } = directorProposal
  if (activeBoardEvent(state) && state.directorTurns - turn <= 3) return
  directorProposal = null
  if (state.directorTurns - turn > 3) return
  const proposal = result ? result.event : localDirector(state)
  const active = activateBoardEvent(state, proposal)
  if (!active) return
  state.boardEvent = active
  if (!result && databaseMatchId) void backend('/analytics/openvino/fallback', {
    method: 'POST', data: {
      match_id: databaseMatchId, turn_number: state.directorTurns, event_type: proposal.event_type,
      target_player: proposal.target_player, headline: proposal.headline, ai_reasoning: proposal.ai_reasoning,
    },
  }).catch(() => {})
  directorDisplay.announce(proposal, !result)
  scene.reactToBoardEvent(active)
  saveMatch()
}

function sync(s, animate = true, newMatch = false) {
  clearTimeout(timer)
  // Metadata packets for the same live turn must preserve its pending input.
  if (!animate && mode === 'online' && room?.started) s = state
  const previous = state
  state = s
  applyAppearance()
  const p = s.turn,
    player = players[p],
    human = controls()
  if (mode === 'local' && human) lastLocalPlayer = p
  if (animate) {
    submittedAction = null
    if (newMatch) {
      wheelOpen(false)
      clearTimeout(toastTimer)
      $('#toast').hidden = true
      emoteTimers.forEach(clearTimeout)
    }
    cancelThrow()
    clearTimeout(impactTimer)
    const serverNow = clockOffset === null ? room?.serverTime : clockOffset + performance.now()
    const offset =
      ['throw', 'moving'].includes(s.phase) && s.event.startAt && Number.isFinite(serverNow)
        ? (s.event.startAt - serverNow) / 1000
        : 0
    entry(s, offset, s.event?.pace ?? (player.bot ? 1.45 : 1))
    const matchId = mode === 'online' ? room?.matchId : localMatchId
    if (s.phase === 'won') reportCompletion(s, mode === 'online' ? room?.matchId : databaseMatchId)
    const reward=recordMatch(s,mode==='online'?[seat]:players.flatMap((user,index)=>user.bot?[]:[index]), Boolean(matchId), matchId)
    if(reward&&(reward.stars||reward.unlocked.length)){
      const details=[]
      if(reward.stars)details.push(`+${reward.stars} Star${reward.stars===1?'':'s'}`)
      if(reward.goals.length)details.push('Daily goal complete')
      if(reward.unlocked.length)details.push(reward.unlocked.map(id=>cosmetics.find(item=>item.id===id)?.name).filter(Boolean).join(', ')+' unlocked')
      toast(details.join(' · '))
    }
    scene.setState(s, human, player.bot, offset, newMatch)
    directorEvent(previous, s, newMatch)
  } else scene.setControls(human && !submittedAction)
  updateStackChoices()
  const lobby = mode === 'online' && !room?.started
  tags.forEach((tag, j) => {
    tag.hidden = !s.pieces[j].length
    tag.classList.toggle('active', p === j)
    tag.querySelector('strong').textContent =
      playerName(j) + (s.rules.format === 'teams' ? ' · ' + (j % 2 ? 'B' : 'A') : '')
    const n = s.pieces[j].filter((v) => v === 56).length,
      score = tag.querySelector('small')
    const place = s.rules.format === 'classic' ? s.finishOrder.indexOf(j) : -1
    score.hidden = !n && place < 0
    score.textContent = place >= 0 ? ordinals[place] : n + '/' + s.pieces[j].length
  })
  const your = mode !== 'local' && p === seat
  $('#status').style.setProperty('--team', colors[p])
  $('#status').textContent = lobby
    ? 'Private table'
    : s.phase === 'won'
      ? your
        ? 'You win!'
        : player.name + ' wins!'
      : your
        ? 'Your turn'
        : player.name + '’s turn'
  if (s.phase === 'won' && s.rules.format === 'teams')
    $('#status').textContent = 'Team ' + (p % 2 ? 'B' : 'A') + ' wins!'
  const roll = human && s.phase === 'roll'
  $('#roll').title = roll && !lobby ? 'Tap to roll or drag to aim' : ''
  if (roll && !lobby) $('#status').textContent += ' · Tap or drag'
  $('#roll').disabled = Boolean(submittedAction) || (!roll && !lobby && s.phase !== 'won')
  $('#roll').classList.toggle('waiting', $('#roll').disabled)
  $('#prompt').textContent = lobby
    ? 'Open room'
    : {
        roll: human ? 'Roll Dice' : player.bot ? 'Thinking…' : 'Waiting…',
        throw: 'Rolling…',
        skip: forfeited(s) ? 'Three sixes!' : 'No Legal Moves',
        choose: human ? 'Pick a piece' : 'Choosing…',
        moving: 'Moving…',
        won: 'Results',
      }[s.phase]
  face(s.phase === 'throw' ? 5 : (s.face ?? 5))
  if (s.phase === 'choose' && human && !lobby) moveSelection(scene.selection)
  $('#friends span').textContent = room
    ? room.ranked
      ? 'Ranked 1v1'
      : 'Room ' + room.code
    : 'Game modes'
  updateClock()
  clearInterval(turnClockTimer)
  if (room?.deadline && socket.connected && !submittedAction) turnClockTimer = setInterval(updateClock, 250)
  if (animate) resultsReady = s.phase === 'won'
  if (s.phase === 'won' && animate) {
    wheelOpen(false)
    if (appScreen.playing) results()
  }
  scheduleAuto()
  if (mode === 'online') return
  saveMatch()
  scheduleLocalTurn()
}
function scheduleLocalTurn() {
  const s = state
  clearTimeout(timer)
  if (mode === 'online' || !localStarted || !appScreen.playing || (offlinePaused && ['roll','choose'].includes(s.phase))) return
  const task = automatic(s, players[s.turn].bot)
  if (task) {
    const handle = setTimeout(() => {
      if (timer === handle) act(task[1], s)
    }, task[0])
    timer = handle
  }
}
function reportCompletion(s, id) {
  if (!id || !matchAccount || reportedMatch === id) return
  const rows = standings(s)
  const ownSeat = mode === 'local' ? players.findIndex((player, p) => !player.bot && s.pieces[p].length) : seat
  if (!rows.some(row => row.p === ownSeat)) return
  reportedMatch = id
  authService.completeMatch({
    id,
    mode: s.rules.format === 'teams' ? '2v2' : s.rules.format.startsWith('blitz') ? 'Quick' : 'Classic',
    ai_director_enabled: Boolean(s.rules.director),
    room_skin: roomKeys[scene.theme],
    winner_seat: s.turn,
    own_seat: ownSeat,
    duration_seconds: Math.max(0, Math.floor((Date.now() - matchStartedAt) / 1000)),
    rankings: rows.map(({ p, rank }) => ({ seat: p, name: players[p].name, rank })),
  }, matchAccount)
}

function local(count = 1, rules = localRules(), saved = null, setup = null) {
  appScreen.go(Screen.PLAYING)
  $('#toast').hidden = true
  if (mode === 'online' || pending) leave()
  mode = count === 1 ? 'solo' : 'local'
  localStarted = true
  localSeats = activeRoster(saved?.activeSeats ?? setup?.activeSeats)
  const roster = saved?.players ?? setup?.players
  const fallback = defaultPlayers(count, rules.format)
  players = Array.isArray(roster) && roster.length === 4 ? fallback.map((player, index) => ({
    name: typeof roster[index]?.name === 'string' ? roster[index].name.slice(0, 12) || player.name : player.name,
    bot: typeof roster[index]?.bot === 'boolean' ? roster[index].bot : player.bot,
  })) : fallback
  seat = count === 1 ? Math.max(0, players.findIndex((player) => !player.bot)) : 0
  localMatchId = saved?.matchId ?? secret()
  databaseMatchId = saved?.databaseMatchId ?? gameUuid()
  matchStartedAt = saved?.matchStartedAt ?? Date.now()
  matchAccount = authService.current()
  beginMatch(localMatchId)
  log = saved?.log || []
  const next = saved?.state ?? fresh(rules, localSeats)
  lastLocalPlayer = next.turn
  close()
  sync(next, true, true)
}
function restartLocal() {
  local(players.filter((player) => !player.bot).length, {
    ...state.rules, threeSixes: localRules().threeSixes,
  }, null, { activeSeats: localSeats, players })
  saveMatch(true)
}
function resume(saved) {
  local(saved.count, saved.state.rules, saved)
  saveMatch(true)
}
function updateClock() {
  const timed=!!(room?.deadline&&room.started&&!players[state.turn].bot&&!submittedAction)
  const ring=tags[state.turn]?.querySelector('.timer-value')
  tags.forEach((tag,p)=>{
    const progress=p===state.turn&&timed
    tag.classList.toggle('timed',progress)
    const mark=tag.querySelector('.timer-value')
    mark?.setAttribute('stroke-dashoffset',progress?'0':'100')
    if(progress){
      const now=clockOffset===null?room.serverTime+performance.now()-room.received:clockOffset+performance.now()
      tag.setAttribute('aria-label',playerName(p)+' · '+Math.max(0,Math.ceil((room.deadline-now)/1000))+' seconds remaining')
    }
    else tag.removeAttribute('aria-label')
  })
  const el=$('#deadline')
  el.hidden=true
  if(!timed){ring?.setAttribute('stroke-dashoffset','100');return}
  const now =
    clockOffset === null
      ? room.serverTime + performance.now() - room.received
      : clockOffset + performance.now()
  const seconds = Math.max(0, Math.ceil((room.deadline - now) / 1000))
  el.textContent = seconds + 's'
  el.classList.toggle('urgent', seconds <= 5)
  const progress=Math.max(0,Math.min(1,(room.deadline-now)/(state.rules.seconds*1000)))
  ring?.setAttribute('stroke-dashoffset',String((1-progress)*100))
}
const ordinals = ['1st', '2nd', '3rd', '4th']
function showPendingResults() {
  if (resultsReady && state.phase === 'won' && !dialog.open && appScreen.playing) results()
}
function results() {
  resultsReady = false
  const rows = standings(state)
  const winners = rows.filter(({ rank }) => rank === 1).map(({ p }) => players[p].name)
  const winner = winners.map(text).join(' &amp; ') + (winners.length > 1 || winners[0] === 'You' ? ' win!' : ' wins!')
  const requested = room?.rematchReady ?? []
  const waiting = room && room.host !== seat && requested.includes(seat)
  modal(
    'won',
    '🏆 ' + winner,
    `<p>${state.forfeit ? 'Victory by forfeit' : formats[state.rules.format].split(' · ')[0] + ' results'}</p>
     <table class="results-table" aria-label="Match results">
     <thead><tr><th>Place</th><th>Player</th><th>Home</th><th>Rolls</th><th>Captures</th></tr></thead>
     <tbody>${rows.map(({ p, rank }) => {
        const { name, stats } = players[p]
        const pieces = state.pieces[p]
        return `<tr><td>${rank ? ordinals[rank - 1] : '—'}</td>
          <th scope="row"><span aria-hidden="true">${starters[p].icon}</span> ${text(name)}${stats ? '<small>' + text(stats.tier) + ' · ' + stats.rating + '</small>' : ''}</th>
          <td>${pieces.filter((v) => v === 56).length}/${pieces.length}</td>
          <td>${state.matchStats?.[p].rolls ?? '—'}</td><td>${state.matchStats?.[p].captures ?? '—'}</td></tr>`
     }).join('')}</tbody></table>
     ${rows.some((row) => row.rank === null) ? '<p>The race ended when the winner finished both pawns.</p>' : ''}
     ${requested.length ? '<p>' + requested.map((p) => text(players[p].name)).join(', ') + ' ready for a rematch.</p>' : ''}
     <button id="again" class="gold" ${waiting ? 'disabled' : ''}>${waiting ? 'Waiting for host' : 'Play Again'}</button>
     <button id="resultsHome">Back to Home</button>
     ${room?.ranked ? '<button id="rankDone">View standings</button>' : ''}`,
  )
  $('#resultsHome').onclick = exitToHome
  $('#again').onclick = () => {
    if (!room) return restartLocal()
    if (room.ranked || room.quick) {
      const { ranked, quick } = room
      const rules = state.rules
      exitToHome()
      return connect('', rules, ranked, quick)
    }
    const id = room.matchId
    const button = $('#again')
    button.disabled = true
    socket.timeout(3500).emit('rematch', id, (error, ack) => {
      if (room?.matchId === id && button.isConnected && (error || !ack?.ok)) {
        button.disabled = false
        toast('Rematch request failed. Try again.')
      }
    })
  }
  if (room?.ranked)
    $('#rankDone').onclick = () => {
      exitToHome()
      friends('', 'ranked')
    }
}
function cameraLabel() {
  $('.camera-mode').textContent = scene.mode
  const label = 'Camera mode · ' + scene.mode
  $('#camera').title = label
  $('#camera').setAttribute('aria-label', label)
}
cameraLabel()
$('#camera').onclick = () => {
  cancelThrow()
  const mode = scene.toggle()
  cameraLabel()
  toast(mode)
}
const canRoll = () =>
  appScreen.playing &&
  state.phase === 'roll' &&
  controls() &&
  !dialog.open &&
  wheel.hidden &&
  (!room || (room.started && socket.connected)) &&
  !$('#roll').disabled
let savedPrompt
const cancelThrow = installThrow({
  button: $('#roll'),
  canvas: $('#scene'),
  scene,
  canRoll,
  player: () => state.turn,
  submit(input) {
    if (!canRoll()) return
    $('#roll').disabled = true
    act({ type: 'roll', input })
  },
  feedback(input) {
    const label = input ? Math.round(input.power * 100) + '% power' : 'Roll Dice'
    if ($('#prompt').textContent !== label) $('#prompt').textContent = label
    if (input) {
      savedPrompt ??= $('#status').textContent
      const spin = Math.round(input.spin * 100)
      $('#status').textContent = 'Release · ' + (spin < 0 ? '↺' : '↻') + ' ' + Math.abs(spin) + '% spin'
    } else if (savedPrompt) {
      $('#status').textContent = savedPrompt
      savedPrompt = null
    }
  },
})
let buttonPressState
$('#roll').addEventListener('pointerdown', () => { buttonPressState = state })
$('#roll').onclick = (e) => {
  if (e.detail && buttonPressState !== state) return
  if (state.phase === 'won') results()
  else if (room && !room.started) lobbyPanel()
  else if (controls() && state.phase === 'choose' && scene.selection !== null)
    act({ type: 'move', i: scene.selection })
  else if (e.detail === 0 && canRoll()) act({ type: 'roll' })
}
document.addEventListener(
  'pointerdown',
  () => {
    unlock()
  },
  { once: true },
)
document.addEventListener('click', (e) => {
  if (!(e.target instanceof Element)) return
  if (!e.target.closest('#smile')) wheelOpen(false)
  if (e.target.closest('button')) play('click')
})
document.addEventListener('keydown', (e) => {
  if (!appScreen.playing || dialog.open || e.repeat) return
  if (e.target instanceof Element && e.target.closest('#director-hud')) return
  if (e.key === 'Escape') {
    if (!wheel.hidden) wheelOpen(false)
    else scene.clearSelection()
    return
  }
  if (e.code === 'KeyE') {
    wheelOpen(wheel.hidden)
    return
  }
  if (/^[1-7]$/.test(e.key) && (e.key!=='7'||collection().owned.includes('victory_confetti'))) {
    sendEmote(Number(e.key) - 1)
    return
  }
  if (!wheel.hidden && e.key.startsWith('Arrow')) {
    e.preventDefault()
    const dir = ['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : -1
    const choices=Array.from(wheel.querySelectorAll('button:not(.hub):not([hidden])'))
    const current=choices.indexOf(document.activeElement)
    choices[(current+dir+choices.length)%choices.length]?.focus()
    return
  }
  if (!wheel.hidden) return
  if (
    ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(e.key) &&
    controls() &&
    state.phase === 'choose'
  ) {
    e.preventDefault()
    scene.cycleMove(['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : -1)
    return
  }
  if (e.code === 'Space' || e.code === 'Enter') {
    if (e.target instanceof Element && e.target.closest('button:not(#roll)')) return
    e.preventDefault()
    unlock()
    if (!$('#roll').disabled) $('#roll').click()
    else if (state.phase === 'choose' && controls()) act({ type: 'move', i: legal(state)[0] })
  }
})
function setSound() {
  const silent = localStorage.silent === 'on'
  setEffects(!silent)
  $('#sound').replaceChildren(createElement(silent ? VolumeX : Volume2))
  $('#sound').title = silent ? 'Unmute sound' : 'Mute sound'
  $('#sound').setAttribute('aria-label', $('#sound').title)
}
setSound()
$('#sound').onclick = () => {
  localStorage.silent = localStorage.silent === 'on' ? 'off' : 'on'
  setSound()
}
$('#help').onclick = () =>
  modal(
    'help',
    'How to play',
    `
  <p>${formats[state.rules.format]} · ${formatHelp(state.rules.format)}</p>
  <div class="rule-strip" aria-label="Core rules">
    <div><b aria-hidden="true">⚅</b><span>Six to leave base</span></div>
    <div><b aria-hidden="true">★</b><span>Stars are safe</span></div>
    <div><b aria-hidden="true">♛</b><span>Exact roll to finish</span></div>
  </div>
  <ol>
    <li><strong>Roll a six</strong> to leave your base. Select a glowing piece to move it clockwise.</li>
    <li>Land on another player’s piece to send it back. All eight stars are safe.</li>
    <li>Roll again after moving on a six${state.rules.captureBonus ? ', a capture,' : ''} or reaching home. If every move is blocked, the turn passes. The three-sixes forfeit is ${state.rules?.threeSixes === false ? 'off' : 'on'} at this table.</li>
    <li>Follow your colored path to the center. You need the exact roll to finish.</li>
  </ol>
  <p>Tap Roll Dice or the die for a standard throw. Hold and drag farther for power, steer sideways to aim, then flick left or right for spin. Press Escape to cancel.</p>
  <p>Hover over a glowing pawn to preview its path, then click to move. On touchscreens, tap once to preview, then tap again to move. When your pawns are stacked, the numbered buttons above the roll control let you move a specific pawn. Arrow keys preview each choice. Enter or Space confirms it, or chooses the first available pawn.</p>
    <p>Smart Auto-Move in Settings plays a forced move for you. The camera button cycles Cinematic Auto, Tactical Locked and Free Orbit. In Free Orbit, drag to rotate and pinch or scroll to zoom. Press E for the emote wheel, or 1–6 for a quick gesture. Confetti and key 7 unlock in your collection.</p>`,
  )
function historyPanel() {
  modal(
    'history',
    'Match history',
    log.length
      ? '<div class="history">' +
          log
            .map(
              (v) =>
                '<div>' +
                team(v.p) +
                '<p><strong>' +
                text(v.name) +
                '</strong> ' +
                text(v.detail) +
                '</p></div>',
            )
            .join('') +
          '</div>'
      : '<p>Roll the die to start recording moves.</p>',
  )
}
$('#history').onclick = historyPanel
const wheel = $('#emotes'),
  opener = $('#smile'),
  emoteTimers = []
function wheelOpen(open) {
  if(confettiButton)confettiButton.hidden=!collection().owned.includes('victory_confetti')
  opener.setAttribute('aria-expanded', String(open))
  wheel.hidden = !open
  $('#emote-dismiss').hidden = !open
  if (open) {
    cancelThrow()
    scene.cancelOrbit()
    wheel.querySelector('button:not([hidden])')?.focus({ preventScroll: true })
  } else if (wheel.contains(document.activeElement)) opener.focus({ preventScroll: true })
}
function emote(p, i) {
  const cue=emotes[i]??(i===6?['Confetti','🎉','victory']:null)
  if(!cue)return
  const el = tags[p].querySelector('em')
  el.textContent = cue[1]
  el.setAttribute('aria-label', cue[0])
  el.getAnimations().forEach((a) => a.cancel())
  el.animate(
    [
      { opacity: 0, scale: '.22' },
      { opacity: 1, scale: '1.16', offset: 0.09 },
      { scale: '1', offset: 0.17 },
      { opacity: 1, scale: '1', offset: 0.85 },
      { opacity: 0, scale: '.85' },
    ],
    { duration: 2150 },
  )
  scene.react(p, i)
  clearTimeout(emoteTimers[p])
  emoteTimers[p] = setTimeout(() => {
    el.textContent = ''
    el.removeAttribute('aria-label')
  }, 2150)
}
function sendEmote(i) {
  if(i===6&&!collection().owned.includes('victory_confetti'))return
  wheelOpen(false)
  if (mode === 'online') {
    if (socket.connected) socket.emit('emote', i)
  } else emote(mode === 'local' ? lastLocalPlayer : seat, i)
}
emotes.forEach(([label, icon], i) => {
  const btn = document.createElement('button')
  btn.setAttribute('aria-label', label)
  btn.setAttribute('aria-keyshortcuts', String(i + 1))
  btn.style.setProperty('--x', String(Math.sin((i * 2*Math.PI) / 7)))
  btn.style.setProperty('--y', String(-Math.cos((i * 2*Math.PI) / 7)))
  btn.innerHTML =
    '<span aria-hidden="true">' + icon + '</span><b>' + label + '</b><small>' + (i + 1) + '</small>'
  btn.onclick = () => sendEmote(i)
  wheel.append(btn)
})
let confettiButton=document.createElement('button')
confettiButton.setAttribute('aria-label','Confetti')
confettiButton.setAttribute('aria-keyshortcuts','7')
confettiButton.style.setProperty('--x',String(Math.sin((6*2*Math.PI)/7)))
confettiButton.style.setProperty('--y',String(-Math.cos((6*2*Math.PI)/7)))
confettiButton.innerHTML='<span aria-hidden="true">🎉</span><b>Confetti</b><small>7</small>'
confettiButton.onclick=()=>sendEmote(6)
confettiButton.hidden=true
wheel.append(confettiButton)
const dismiss = document.createElement('button')
dismiss.className = 'hub'
dismiss.setAttribute('aria-label', 'Close emote wheel')
dismiss.append(createElement(X))
dismiss.onclick = () => wheelOpen(false)
wheel.append(dismiss)
opener.onclick = () => wheelOpen(wheel.hidden)
function phrase(p, i) {
  if (phrases[i]) toast(playerName(p) + ' · ' + phrases[i])
}
socket.on('phrase', phrase)
function social() {
  modal(
    'chat',
    'Table chat',
    `
    <div class="grid">${phrases.map((v, i) => '<button data-phrase="' + i + '">' + v + '</button>').join('')}</div>
    ${
      room
        ? `<hr><h3>Voice chat</h3>
      <p id="voiceStatus" role="status"></p>
      ${voice.active ? '<div class="line"><button id="mic">' + (voice.muted ? 'Unmute mic' : 'Mute mic') + '</button><button id="exitVoice">Leave voice</button></div>' : '<button class="gold" id="joinVoice">Join voice</button>'}`
        : ''
    }`,
  )
  for (const btn of content.querySelectorAll('[data-phrase]'))
    btn.onclick = () => {
      const i = Number(btn.dataset.phrase)
      close()
      if (room) socket.emit('phrase', i)
      else phrase(mode === 'local' ? lastLocalPlayer : seat, i)
    }
  if (!room) return
  voiceStatus()
  if ($('#joinVoice'))
    $('#joinVoice').onclick = async (e) => {
      e.target.disabled = true
      const error = await voice.start()
      if (panel !== 'chat') return
      if (error) {
        $('#voiceStatus').textContent = error
        e.target.disabled = false
      } else social()
    }
  if ($('#mic'))
    $('#mic').onclick = () => {
      voice.toggle()
      social()
    }
  if ($('#exitVoice'))
    $('#exitVoice').onclick = () => {
      voice.stop()
      social()
    }
}
function voiceStatus() {
  $('#chat').classList.toggle('live', voice.active && !voice.muted)
  $('#chat').title = voice.active
    ? voice.muted
      ? 'Voice muted'
      : 'Microphone on · Table chat'
    : 'Quick chat and voice'
  if (!$('#voiceStatus')) return
  const names = players.filter((v) => v.voice).map((v) => v.name)
  $('#voiceStatus').textContent = names.length
    ? 'In voice · ' + names.join(', ')
    : 'Join to share microphone audio with other voice participants.'
}
$('#chat').onclick = social
function confirmNew(onYes, replacesSave = false) {
  const hasSavedProgress = replacesSave && !localStarted && readSave()?.state.seq > 0
  if (!hasSavedProgress && ((!state.seq && !room?.started) || state.phase === 'won')) return onYes()
  modal(
    'reset',
    mode === 'online' ? 'Leave the room?' : 'Start a new match?',
    mode === 'online'
      ? room?.ranked
        ? '<p>Leaving a ranked match counts as a loss.</p>'
        : '<p>A bot will take over your pieces.</p>'
      : '<p>Your current match will end.</p>',
  )
  content.insertAdjacentHTML(
    'beforeend',
    '<button class="gold" id="accept">Continue</button><button id="cancel">Keep playing</button>',
  )
  $('#accept').onclick = onYes
  $('#cancel').onclick = close
}
$('#settings').onclick = () => {
  const online = mode === 'online'
  const nextMatch = !online && state.seq > 0
  modal(
    'settings',
    'Game settings',
    `
    <p>${mode === 'online' ? (room.ranked ? 'Ranked' : 'Private room ' + room.code) : mode === 'local' ? 'Pass and play' : 'Single player'} · ${formats[state.rules.format]}</p>
    <label>Room Skin<select id="arena">${themes.map((v, i) => '<option value="' + i + '">' + v + '</option>').join('')}</select></label>
    <label class="option"><span>Smart Auto-Move<small>Move automatically with one legal choice</small></span><input type="checkbox" id="smart" ${localStorage.smartMove === 'on' ? 'checked' : ''}></label>
    <label class="option"><span>OpenVINO telemetry<small>Show the Director device and last inference time</small></span><input type="checkbox" id="director-telemetry-setting" ${localStorage.directorTelemetry !== 'off' ? 'checked' : ''}></label>
    <label class="option"><span>Three sixes forfeit the turn<small>${online ? 'Set by the host before the match' : nextMatch ? 'For your next match · Currently ' + (state.rules.threeSixes ? 'on' : 'off') : 'Applies to this match'}</small></span><input type="checkbox" id="forfeit" ${(online ? state.rules.threeSixes : localRules().threeSixes) ? 'checked' : ''} ${online ? 'disabled' : ''}></label>
    <label class="option"><span>Ambient lounge music<small>Grows brighter when someone has three pieces home</small></span><input type="checkbox" id="music" ${localStorage.music !== 'off' ? 'checked' : ''}></label>
    <label class="option"><span>Haptic feedback<small>Dice, captures and sixes</small></span><input type="checkbox" id="haptics" ${localStorage.haptics !== 'off' ? 'checked' : ''}></label>
    <button id="wardrobe">Collection · ${collection().stars} Stars</button>
    <button id="audio">Sound effects · ${localStorage.silent === 'on' ? 'Off' : 'On'}</button>
    <label>Camera default<select id="angle">${options(Object.fromEntries(['Cinematic Auto','Tactical Locked','Free Orbit'].map(value=>[value,value])), scene.mode)}</select></label>
    <label>Graphics quality<select id="quality">${options({low:'Low',balanced:'Balanced',high:'High'}, scene.quality)}</select></label>
    <button id="restart" class="gold">${mode === 'online' ? 'Leave room' : 'New match'}</button>`,
  )
  $('#smart').onchange = (e) => {
    localStorage.smartMove = e.target.checked ? 'on' : 'off'
  }
  $('#director-telemetry-setting').onchange = (e) => {
    localStorage.directorTelemetry = e.target.checked ? 'on' : 'off'
    directorDisplay.showTelemetry()
  }
  $('#music').onchange = (e) => setMusic(e.target.checked)
  $('#haptics').onchange = (e) => (localStorage.haptics = e.target.checked ? 'on' : 'off')
  $('#wardrobe').onclick=()=>friends('','collection')
  if (!online)
    $('#forfeit').onchange = (e) => {
      localStorage.threeSixes = e.target.checked ? 'on' : 'off'
      if (!state.seq) state.rules.threeSixes = e.target.checked
    }
  $('#restart').onclick = () =>
    confirmNew(() =>
      online
        ? local()
        : restartLocal(),
    )
  $('#arena').value = scene.theme
  $('#arena').onchange = (e) => {
    persistRoom(Number(e.target.value))
    close()
  }
  $('#angle').onchange = (event) => {
    scene.setCameraMode(event.target.value)
    cameraLabel()
  }
  $('#quality').onchange = (event) => scene.setQuality(event.target.value)
  $('#audio').onclick = () => {
    $('#sound').click()
    $('#audio').textContent = 'Sound effects · ' + (localStorage.silent === 'on' ? 'Off' : 'On')
  }
}

function formatHelp(format) {
  if (format === 'teams')
    return 'Red and Yellow play against Green and Blue. Partners share tiles and win together when all eight pawns finish. Finished players sit out.'
  if (format === 'blitz' || format === 'blitzDuel')
    return 'Start with one pawn on the track. Finish both to win. Faster turns aim for 5–10 minutes.'
  if (format === 'duel') return 'Red plays Yellow across the table. Bring all four pawns home first.'
  return 'Bring all four pawns home to earn your place. Play continues until only one player remains.'
}
function options(items, value) {
  return Object.entries(items)
    .map(
      ([k, v]) =>
        '<option value="' + k + '" ' + (k === String(value) ? 'selected' : '') + '>' + v + '</option>',
    )
    .join('')
}
let roomWrite = Promise.resolve()
function persistRoom(id) {
  scene.switchTheme(id)
  const profile = authService.current()
  if (profile?.provider === 'sqlite' && roomKeys[id]) {
    roomWrite = roomWrite.then(async () => {
      const current = authService.current()
      if (current?.id === profile.id && current.room_skin !== roomKeys[id])
        await authService.updateProfile(current, { room_skin: roomKeys[id] })
    }).catch(() => {})
  }
}
function secret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('')
}
function gameUuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
function profile() {
  return (localStorage.rankProfile ??= secret())
}
function statsLine(stats) {
  return stats.tier + ' · ' + stats.rating + ' points · ' + stats.streak + ' win streak'
}
const unlockText={
  outfit_rose:'Win 1 match',dice_wood:'Play 2 matches',accessory_crown:'Win 3 matches',
  outfit_moon:'Win 5 matches',dice_crystal:'Play 6 matches',dice_neon:'Capture 10 pawns',
  board_moon:'Win 8 matches',victory_confetti:'Complete 3 daily goals',dice_gold:'Win 12 matches',
  board_aurora:'Win 15 matches',accessory_halo:'Win 20 matches',
}
function collectionPanel(){
  const data=collection()
  const cards=cosmetics.map(item=>{
    const isOwned=data.owned.includes(item.id),isEquipped=data.equipped[item.type]===item.id
    const status=isEquipped?'Equipped':isOwned?'Equip':`${item.cost} Stars`
    const progress=unlockText[item.id]
    return `<article class="cosmetic-card"><span class="cosmetic-swatch ${item.type}" aria-hidden="true"></span><div class="cosmetic-copy"><strong>${item.name}</strong><small>${item.detail}</small>${!isOwned&&progress?`<small class="unlock-hint">Match unlock · ${progress}</small>`:''}</div><button class="cosmetic-action ${isEquipped?'selected':''}" ${isEquipped?'disabled':''} ${isOwned?'data-equip="'+item.id+'"':'data-buy="'+item.id+'"'}>${status}</button></article>`
  }).join('')
  modal('collection','The Table Collection',`
    <div class="collection-summary"><strong>✦ ${data.stars} Stars</strong><span>${data.games} matches · ${data.wins} wins · ${data.captures} captures</span></div>
    <h3>Daily goals</h3><div class="daily-goals">${data.goals.map(goal=>`<div class="daily-goal"><div><span>${goal.label}</span><strong>${goal.complete?'Claimed':`${goal.value}/${goal.target}`}</strong></div><div class="goal-track"><i style="width:${Math.round(goal.value/goal.target*100)}%"></i></div></div>`).join('')}</div>
    <h3>Cosmetics</h3><p class="collection-note">Earn a Star after each finished match and one more for a win. Spend Stars on looks; milestone rewards unlock as you play.</p>
    <div class="cosmetic-list">${cards}</div><button id="collectionDone" class="gold">Done</button>`)
  $('#collectionDone').onclick=close
  for(const button of content.querySelectorAll('[data-buy]'))button.onclick=()=>{
    const id=button.dataset.buy,result=buy(id)
    if(result.ok){applyAppearance(true);if(mode==='online'&&socket.connected)socket.emit('appearance',collection().equipped);toast('Unlocked '+(cosmetics.find(v=>v.id===id)?.name??'cosmetic'));collectionPanel()}
    else if(result.unlocked){collectionPanel()}
    else toast(result.short?`Need ${result.short} more Stars`:'Keep playing to unlock this reward')
  }
  for(const button of content.querySelectorAll('[data-equip]'))button.onclick=()=>{
    const id=button.dataset.equip
    if(equip(id).ok){applyAppearance(true);if(mode==='online'&&socket.connected)socket.emit('appearance',collection().equipped);toast('Equipped '+(cosmetics.find(v=>v.id===id)?.name??'cosmetic'));collectionPanel()}
  }
}
function showBoard() {
  const target = $('#ladder')
  const reader = io({ forceNew: true, reconnection: false, timeout: 4000 })
  reader.timeout(6000).emit('leaderboard', profile(), (err, board) => {
    reader.disconnect()
    if (!target.isConnected) return
    if (err || !board) {
      target.textContent = 'Ranked standings are currently unavailable.'
      return
    }
    target.innerHTML =
      '<p>' +
      statsLine(board.me) +
      '</p><h3>Leaderboard · ' +
      board.month +
      '</h3>' +
      (board.leaders
        .map(
          (u, i) =>
            '<div class="row"><strong>' +
            (i + 1) +
            '</strong>' +
            text(u.name) +
            '<span>' +
            u.tier +
            ' · ' +
            u.rating +
            '</span></div>',
        )
        .join('') || '<p>Finish a ranked match to enter this season.</p>')
  })
}
const matchSetupModal = createMatchSetupModal({
  content, modal, close, readSave, resume, currentRules: () => state.rules, localRules,
  roomSettings: { themes, current: () => scene.theme, select: persistRoom },
  startLocal(count, rules, setup) {
    confirmNew(() => {
      local(count, rules, null, setup)
      saveMatch(true)
    }, true)
  },
  startOnline(...args) {
    confirmNew(() => connect(...args))
  },
  showBoard, formatHelp, options,
})
function friends(code = '', tab = code ? 'private' : 'offline') {
  if (tab === 'collection') return collectionPanel()
  if (room) return lobbyPanel()
  matchSetupModal.showModes(code, tab)
}
function matchSetup(kind) {
  if (room) return lobbyPanel()
  matchSetupModal.showSetup(kind)
}
$('#friends').onclick = () => friends()
function lobbyPanel() {
  const host = room.host === seat
  const rules = room.state.rules
  const edit = host && !room.started
  const url = new URL(location.href)
  if (['localhost', '127.0.0.1'].includes(url.hostname) && room.lan) url.hostname = room.lan
  url.searchParams.set('room', room.code)
  modal(
    'lobby',
    room.ranked ? 'Ranked 1v1' : 'Private room',
    `
    ${room.ranked || room.quick ? '' : '<div class="invite"><strong>' + room.code + '</strong><button id="copyCode">Copy code</button><button id="copy">Copy invite</button></div>'}
    <p>${formats[rules.format]} · ${room.started ? 'Seats locked' : 'Bots fill empty seats'}</p>
    ${seatsFor(rules.format)
      .map((p) => {
        const v = players[p]
        const role = v.reconnectUntil
          ? 'Reconnecting'
          : v.bot
            ? 'Bot'
            : p === room.host && !room.ranked
              ? 'Host'
              : p === seat
                ? 'You'
                : 'Ready'
        return (
          '<div class="row">' +
          team(p) +
          text(v.name) +
          '<span>' +
          (v.stats ? v.stats.tier + ' ' + v.stats.rating + ' · ' : '') +
          (rules.format === 'teams' ? 'Team ' + (p % 2 ? 'B' : 'A') + ' · ' : '') +
          role +
          '</span></div>'
        )
      })
      .join('')}
    <fieldset ${edit ? '' : 'disabled'}>
    <label class="option">Three sixes forfeit the turn<input id="roomRule" type="checkbox" ${rules.threeSixes ? 'checked' : ''}></label>
    <label class="option">Bonus roll on capture<input id="captureRule" type="checkbox" ${rules.captureBonus ? 'checked' : ''}></label>
    <label class="option">Turn timer<select id="seconds">${options({ 15: '15 seconds', 20: '20 seconds' }, rules.seconds)}</select></label>
    </fieldset>
    ${!room.started ? (host ? '<button id="start" class="gold">Start match</button>' : '<p>Waiting for the host to start.</p>') : '<button id="resume" class="gold">Back to match</button>'}
    <button id="leave">Leave room</button>`,
  )
  if (edit) {
    $('#roomRule').onchange = (e) => socket.emit('rules', { threeSixes: e.target.checked })
    $('#captureRule').onchange = (e) => socket.emit('rules', { captureBonus: e.target.checked })
    $('#seconds').onchange = (e) => socket.emit('rules', { seconds: Number(e.target.value) })
  }
  if ($('#copy')) {
    $('#copy').hidden = room.started
    $('#copy').onclick = async (event) => {
      const button = event.currentTarget
      try {
        await navigator.clipboard.writeText(url.href)
        button.textContent = 'Copied!'
      } catch {
        if (!button.isConnected || !dialog.open) return
        const input = document.createElement('input')
        input.value = url.href
        button.parentElement.replaceChildren(input)
        input.select()
      }
    }
  }
  if ($('#copyCode')) {
    $('#copyCode').hidden = room.started
    $('#copyCode').onclick = async (event) => {
      const button = event.currentTarget
      const code = room.code
      try {
        await navigator.clipboard.writeText(code)
        button.textContent = 'Copied!'
      } catch {
        if (!button.isConnected || !dialog.open) return
        const input = document.createElement('input')
        input.readOnly = true
        input.value = code
        input.setAttribute('aria-label', 'Room code')
        button.parentElement.replaceChildren(input)
        input.select()
      }
    }
  }
  if ($('#start')) $('#start').onclick = () => socket.emit('start')
  if ($('#resume')) $('#resume').onclick = () => {
    openTable()
    close()
  }
  $('#leave').onclick = () => confirmNew(() => local())
}
function leave() {
  voice.stop()
  voiceStatus()
  pending = null
  submittedAction = null
  if (socket.connected) socket.emit('leave')
  socket.disconnect()
  room = null
  sessionStorage.removeItem('currentRoom')
  history.replaceState(null, '', location.pathname)
}
function exitToHome() {
  if (!room && localStarted) {
    delete state.boardEvent
    saveMatch(true)
  }
  if (room || pending) leave()
  appScreen.go(Screen.HOME)
  offlinePaused = false
  localStarted = false
  localMatchId = localSeats = databaseMatchId = null
  matchAccount = null
  lastLocalPlayer = seat = 0
  mode = 'solo'
  log = []
  players = defaultPlayers(1)
  close()
  sync(fresh(localRules()), true, true)
  showHome()
}
function fail(message) {
  const code = pending?.code || '',
    ranked = pending?.ranked,
    quick = pending?.quick
  leave()
  if (mode === 'online') local()
  else sync(state, false)
  if (quick) matchSetup('quick')
  else friends(code, ranked ? 'ranked' : 'private')
  const error = $('#setup-error') ?? $('#error')
  if (error) {
    error.textContent = message
    error.hidden = false
  }
}
function connect(code, rules = {}, ranked = false, quick = false) {
  sessionStorage.token ??= secret()
  pending = {
    token: sessionStorage.token,
    name: localStorage.playerName || '',
    code,
    rules,
    ranked,
    quick,
    profile: ranked ? profile() : undefined,
    appearance: collection().equipped,
  }
  clearTimeout(timer)
  modal('connecting', 'Connecting…', '<p>Finding your table.</p>')
  socket.connect()
}
function joined(result) {
  if (!pending) return
  seat = result.seat
  pending.code = result.code
  sessionStorage.currentRoom = result.code
  mode = 'online'
  history.replaceState(null, '', location.pathname + '?room=' + result.code)
}
socket.on('matched', joined)
socket.on('connect', () => {
  clockOffset = null
  sampleClock()
  clearInterval(clockTimer)
  clockTimer = setInterval(sampleClock, 30000)
  if (!pending) return
  const request = pending
  socket.timeout(6000).emit('enter', request, (err, result) => {
    if (pending !== request) return
    if (err || result?.error) return fail(result?.error || 'The server did not respond.')
    if (result.queued) {
      modal(
        'queue',
        'Finding a rival',
        (request.quick
          ? '<p>Waiting for ' + result.seats + ' players for ' + formats[request.rules.format] + '.</p>'
          : '<p>' + statsLine(result.stats) + '</p><p>The rating range widens as we look for a ranked opponent.</p>') +
        '<button id="cancelQueue">Cancel search</button>',
      )
      $('#cancelQueue').onclick = close
      return
    }
    joined(result)
  })
})
socket.on('connect_error', () => {
  if (!room && pending) fail('Room server unavailable. Check your connection.')
})
socket.on('disconnect', (reason) => {
  voiceStatus()
  clearInterval(clockTimer)
  clearInterval(turnClockTimer)
  clockSamples.forEach(clearTimeout)
  clockSamples.clear()
  cancelThrow()
  submittedAction = null
  if (mode === 'online') scene.setControls(false)
  scene.aim(null)
  if (reason !== 'io client disconnect' && room) {
    modal(
      'connecting',
      'Reconnecting…',
      '<p>A bot is covering your turns. Your seat is reserved for 60 seconds.</p><button id="offline">Return to solo play</button>',
    )
    $('#offline').onclick = () => local()
  }
})
socket.on('sync', (data) => {
  if (!pending || data.code !== pending.code) return
  const previous = room
  room = data
  room.received = performance.now()
  players = room.players
  if(room.started&&room.matchId)beginMatch(room.matchId)
  applyAppearance()
  voice.sync(players, seat)
  voiceStatus()
  const newMatch = previous?.matchId !== data.matchId
  if (data.started && (newMatch || !previous?.started)) {
    matchStartedAt = data.startedAt ?? Date.now()
    matchAccount = authService.current()
  }
  if (newMatch) log = []
  if (panel === 'connecting' && data.state.phase === 'won') resultsReady = true
  if (!room.started) {
    if (!previous || panel === 'connecting' || panel === 'lobby') lobbyPanel()
  }
  else if (
    !previous?.started ||
    panel === 'connecting' ||
    panel === 'queue' ||
    (newMatch && appScreen.playing)
  ) {
    if (!previous?.started && appScreen.current === Screen.SETUP) openTable()
    close()
  } else if (panel === 'lobby') lobbyPanel()
  if (previous?.started && room.started) {
    players.forEach((u, p) => {
      if (u.reconnectUntil && !previous.players[p].reconnectUntil)
        toast(u.name + ' disconnected · Bot covering')
      if (u.online && previous.players[p].reconnectUntil) toast(u.name + ' rejoined')
    })
  }
  sync(
    data.state,
    previous?.state.seq !== data.state.seq ||
      previous?.matchId !== data.matchId ||
      previous?.started !== room.started ||
      (!room.started && previous?.state.rules.format !== data.state.rules.format),
    newMatch,
  )
  if (panel === 'won' && state.phase === 'won' && previous?.state.phase === 'won' &&
      (previous.host !== room.host || String(previous.rematchReady) !== String(room.rematchReady))) results()
})
socket.on('emote', emote)
sync(state)
function openTable() {
  appScreen.go(Screen.PLAYING)
  scheduleAuto()
  if (['roll','choose'].includes(state.phase)) scheduleLocalTurn()
}
export const table = {
  open() {
    if (room && !room.started) lobbyPanel()
    else {
      openTable()
      showPendingResults()
    }
  },
  modes: friends,
  setup: matchSetup,
  readSave,
  resume,
  connect,
  invite(code) {
    if (code === sessionStorage.currentRoom) connect(code)
    else friends(code)
  },
  get active() { return Boolean(room || pending || localStarted) },
  get online() { return Boolean(room || pending) },
  settings: () => $('#settings').click(),
  toggleSound: () => $('#sound').click(),
  toggleMusic: () => setMusic(localStorage.music === 'off'),
  help: () => $('#help').click(),
  showPanel: (title, html) => modal('lobbyUtility', title, html),
  closePanel: close,
  onPanelClose(callback) { dialog.addEventListener('close', callback, { once: true }) },
  get theme() { return scene.theme },
  themeNames: themes,
  restoreProfileLook(profile) {
    if (profile?.provider !== 'sqlite') return
    const room = roomKeys.indexOf(profile.room_skin)
    if (room >= 0) scene.switchTheme(room)
    restoreProfileDice(tableDice(profile.dice_skin))
    applyAppearance(true)
  },
  previewTheme: (id) => scene.switchTheme(id, false),
  previewDie: (id) => scene.dieSkin(id),
  previewBoard: (board) => scene.cosmetics({board}),
  restoreLook: () => applyAppearance(true),
  equipTable(theme, die, board) {
    scene.switchTheme(theme)
    equip(die)
    equip(board)
    applyAppearance(true)
    if (mode === 'online' && socket.connected) socket.emit('appearance', collection().equipped)
  },
  collection: collectionPanel,
  home(callback) {
    showHome = callback
    $('#home').onclick = matchMenu
  },
  signOut(callback) {
    if (!room && !pending) return callback()
    confirmNew(() => {
      local()
      localStarted = false
      appScreen.go(Screen.HOME)
      callback()
    })
  },
}
function matchMenu() {
  if (!room) {
    offlinePaused = true
    if (['roll','choose'].includes(state.phase)) clearTimeout(timer)
  }
  const canRestart = !room || (!room.ranked && !room.quick && room.host === seat)
  modal('pause', 'Match menu', `
    <p>${room ? 'The online table keeps playing while this menu is open.' : 'Your table is paused.'}</p>
    <button class="gold" id="menuResume">Resume</button>
    <button id="menuRestart" ${canRestart ? '' : 'disabled'}>Restart Match</button>
    <button id="menuSettings">Settings</button>
    <button id="menuExit">Exit to Home Page</button>
  `)
  $('#menuResume').onclick = close
  $('#menuSettings').onclick = () => $('#settings').click()
  $('#menuRestart').onclick = () => {
    modal('restartConfirm', 'Restart this match?', '<p>Current match progress will reset.</p><button class="gold" id="menuYes">Restart match</button><button id="menuBack">Cancel</button>')
    $('#menuYes').onclick = () => {
      if (room) {
        socket.emit('restart', room.matchId)
        close()
      } else restartLocal()
    }
    $('#menuBack').onclick = matchMenu
  }
  $('#menuExit').onclick = () => {
    modal('exitConfirm', 'Exit to Home?', `<p>${room?.ranked ? 'Leaving a ranked match forfeits it.' : room ? 'You will leave the online room.' : 'You can resume your match from the lobby.'}</p><button class="gold" id="menuYes">Exit to Home</button><button id="menuBack">Cancel</button>`)
    $('#menuYes').onclick = exitToHome
    $('#menuBack').onclick = matchMenu
  }
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register(new URL('./offline.js', document.baseURI))
      const registration = await navigator.serviceWorker.ready
      await document.fonts.ready
      const files = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
      registration.active.postMessage({ type: 'cache-game', files: [...new Set(files)] })
    } catch {
      console.warn('Offline cache unavailable')
    }
  })
}
