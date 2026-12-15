import { formats, names, seatsFor } from './rules.js'

const cornerOptions = { 0: 'Red', 1: 'Green', 2: 'Yellow', 3: 'Blue' }
const hostedDemo = import.meta.env.MODE === 'pages'

export function createMatchSetupModal({
  content,
  modal,
  close,
  readSave,
  resume,
  currentRules,
  localRules,
  startLocal,
  startOnline,
  showBoard,
  formatHelp,
  options,
  roomSettings,
}) {
  const $ = (selector) => content.querySelector(selector)
  const roomPicker = () => `<label>Room Skin<select name="roomSkin">${options(roomSettings.themes, roomSettings.current())}</select></label>`
  function bindRoomPicker() {
    $('[name="roomSkin"]').onchange = (event) => roomSettings.select(Number(event.target.value))
  }

  function showModes(code = '', tab = code ? 'private' : 'offline') {
    if (hostedDemo) tab = 'offline'
    const offline = tab === 'offline',
      ranked = tab === 'ranked'
    const saved = readSave()
    const rules = currentRules()
    const initial = rules.format
    const tabs = { offline: 'Offline', private: 'Private', ranked: 'Ranked' }
    modal(
      'friends',
      'Game modes',
      `
      ${hostedDemo ? '' : `<div class="tabs">${Object.entries(tabs)
        .map(
          ([id, label]) =>
            '<button data-tab="' + id + '" aria-pressed="' + (tab === id) + '">' + label + '</button>',
        )
        .join('')}</div>`}
      ${roomPicker()}
      ${offline ? '' : '<label>Your name<input id="name" autocomplete="nickname" placeholder="Player" maxlength="12"></label>'}
      ${
        ranked
          ? `<h3>Classic 1v1</h3><p>Match with a player near your rating. Leaving a match forfeits it.</p>
         <button class="gold" id="find">Find match</button><div id="ladder">Loading standings…</div>`
          : `${offline && saved ? '<button id="resumeSave">Resume · ' + formats[saved.state.rules.format] + '</button>' : ''}
         <label>Format<select id="format">${options(formats, initial)}</select></label>
         <p id="formatHelp">${formatHelp(initial)}</p>
         ${
           offline
             ? `<label>Players<select id="humans"></select></label>
           <label id="difficultyLabel">Bot difficulty<select id="difficulty">${options({ easy: 'Easy', normal: 'Normal', expert: 'Expert' }, rules.difficulty)}</select></label>
           <button id="playLocal" class="gold">Start match</button>`
             : `<button class="gold" id="create">Create private room</button>
          <div class="line"><input id="code" inputmode="numeric" aria-label="Room code" placeholder="6-digit code" maxlength="6"><button id="join">Join</button></div>`
         }
      `
      }
      <p id="error" role="alert"></p>`,
    )
    bindRoomPicker()
    for (const btn of content.querySelectorAll('[data-tab]'))
      btn.onclick = () => showModes(code, btn.dataset.tab)
    if (!offline) {
      $('#name').value = localStorage.playerName || ''
      $('#name').oninput = () => (localStorage.playerName = $('#name').value.trim())
    }
    if (ranked) {
      $('#find').onclick = () => startOnline('', {}, true)
      showBoard()
      return
    }
    function refresh() {
      const format = $('#format').value
      $('#formatHelp').textContent = formatHelp(format)
      if (!offline) return
      const max = seatsFor(format).length
      const count = Math.min(max, Number($('#humans').value) || 1)
      const items = { 1: 'Solo vs bots' }
      for (let n = 2; n <= max; n++)
        items[n] = 'Pass and play · ' + n + ' players' + (n < max ? ' + bots' : '')
      $('#humans').innerHTML = options(items, count)
      $('#difficultyLabel').hidden = count === max
    }
    $('#format').onchange = refresh
    if (offline) {
      $('#humans').onchange = refresh
      refresh()
      if (saved)
        $('#resumeSave').onclick = () => {
          const latest = readSave()
          if (latest) resume(latest)
          else close()
        }
      $('#playLocal').onclick = () => {
        const count = Number($('#humans').value)
        const rules = { ...localRules(), format: $('#format').value, difficulty: $('#difficulty').value }
        startLocal(count, rules)
      }
      return
    }
    $('#code').value = code
    $('#join').onclick = () => {
      const value = $('#code').value.trim()
      if (!/^\d{6}$/.test(value)) return ($('#error').textContent = 'Enter a six-digit room code.')
      startOnline(value)
    }
    $('#create').onclick = () => {
      const rules = { ...localRules(), format: $('#format').value }
      startOnline('', rules)
    }
    $('#code').onkeydown = (e) => {
      if (e.key === 'Enter') $('#join').click()
    }
  }
  function showSetup(kind, count = kind === 'solo' ? 4 : 2, previous = [], director = true) {
    const solo = kind === 'solo',
      pass = kind === 'pass',
      quick = kind === 'quick'
    modal(
      'matchSetup',
      { solo: 'Vs. AI Bots', pass: 'Pass & Play', quick: 'Play Online' }[kind],
      `
      <form id="lobbyMatchForm">
        ${roomPicker()}
        ${quick ? '' : `<label>Board mode<select name="director"><option value="on" ${director ? 'selected' : ''}>Ludo 3.0 AI Director Mode</option><option value="off" ${director ? '' : 'selected'}>Classic Mode</option></select></label>`}
        ${quick ? '<label>Mode<select name="variant"><option value="classic">Classic</option><option value="quick">Quick</option><option value="teams">2v2</option></select></label>' : ''}
        <label>${pass ? 'Human players' : 'Table size'}<select name="size">${options(pass ? { 2: '2 players', 3: '3 players', 4: '4 players' } : { 2: '2 players', 4: '4 players' }, count)}</select></label>
        ${
          solo
            ? `<label>Bot difficulty<select name="difficulty">${options({ easy: 'Easy', normal: 'Medium', expert: 'Hard' }, 'normal')}</select></label>
            <label>Your corner color<select name="corner">${options(cornerOptions, 0)}</select></label>`
            : ''
        }
        ${
          pass
            ? Array.from(
                { length: count },
                (_, index) => `
          <div class="setup-seat">
            <label>Player ${index + 1} name<input name="name${index}" maxlength="12" placeholder="Player ${index + 1}"></label>
            <label>Corner color<select name="corner${index}">${options(cornerOptions, previous[index]?.corner ?? index)}</select></label>
          </div>`,
              ).join('')
            : ''
        }
        ${quick ? '<p>The match starts when all seats fill.</p>' : ''}
        <p id="setup-error" role="alert" hidden></p>
        <button class="gold" type="submit">${quick ? 'Find match' : 'Start match'}</button>
      </form>
      ${quick ? '<button id="rankedSetup">Ranked 1v1</button>' : ''}`,
    )
    bindRoomPicker()
    const form = $('#lobbyMatchForm')
    const fields = form.elements
    const readRoster = () =>
      Array.from({ length: count }, (_, index) => ({
        name: fields['name' + index].value.trim() || 'Player ' + (index + 1),
        corner: Number(fields['corner' + index].value),
      }))
    if (pass) {
      previous.slice(0, count).forEach(({ name }, index) => {
        fields['name' + index].value = name
      })
      if (!previous.length) fields.name0.value = localStorage.playerName || ''
      fields.size.onchange = () => showSetup(kind, Number(fields.size.value), readRoster(), fields.director.value === 'on')
    }
    if (quick) {
      fields.variant.onchange = () => {
        const teams = fields.variant.value === 'teams'
        if (teams) fields.size.value = '4'
        fields.size.disabled = teams
      }
      $('#rankedSetup').onclick = () => showModes('', 'ranked')
    }
    form.onsubmit = (event) => {
      event.preventDefault()
      const duel = fields.size.value === '2'
      if (pass) {
        const roster = readRoster()
        const activeSeats = roster.map(({ corner }) => corner)
        if (new Set(activeSeats).size !== count) {
          $('#setup-error').textContent = 'Choose a different corner color for each player.'
          $('#setup-error').hidden = false
          return
        }
        const players = names.map((name, p) => {
          const participant = roster.find(({ corner }) => p === corner)
          return participant ? { name: participant.name, bot: false } : { name, bot: true }
        })
        return startLocal(count, { ...localRules(), director: fields.director.value === 'on' }, { activeSeats, players })
      }
      if (solo) {
        const corner = Number(fields.corner.value)
        const activeSeats = duel ? [corner, (corner + 2) % 4] : [0, 1, 2, 3]
        const players = names.map((name, p) => ({
          name: p === corner ? localStorage.playerName || 'You' : name,
          bot: p !== corner,
        }))
        const rules = {
          ...localRules(),
          director: fields.director.value === 'on',
          format: duel ? 'duel' : 'classic',
          difficulty: fields.difficulty.value,
        }
        return startLocal(1, rules, { activeSeats, players })
      }
      const variant = fields.variant.value
      const format =
        variant === 'teams'
          ? 'teams'
          : variant === 'quick'
            ? duel
              ? 'blitzDuel'
              : 'blitz'
            : duel
              ? 'duel'
              : 'classic'
      startOnline('', { format }, false, true)
    }
  }

  return { showModes, showSetup }
}
