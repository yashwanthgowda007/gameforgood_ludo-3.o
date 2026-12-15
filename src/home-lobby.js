import { Volume2, VolumeX, createElement } from 'lucide'
import { formats } from './rules.js'
import { cosmetics, snapshot } from './collection.js'
import { Screen } from './app-screen.js'
import { starter, starters } from './starter-avatars.js'
import { profileDice, roomKeys } from './profile-skins.js'
import {
  brand,
  escapeAttribute,
  icon,
  inviteCode,
  message,
  paint,
  playerNamePattern,
} from './screen-ui.js'

const hostedDemo = import.meta.env.MODE === 'pages'

export function createHomeLobby({ root, table, authService, onUpgrade, onSignOut }) {
  let account = null

  function show(profile = authService.current() ?? account) {
    account = profile
    localStorage.playerName = profile.name
    render()
  }

  function modeCard(action, art, title, detail) {
    return `<button class="lobby-mode ${action}" data-action="${action}">
      <span class="mode-icon">${icon(art)}</span>
      <span class="mode-copy"><strong>${title}</strong><small>${detail}</small></span>
      ${icon('ArrowRight')}
    </button>`
  }

  function profilePanel(customize = false) {
    const inventory = snapshot()
    const startingTheme = table.theme
    const starterOptions = starters
      .map(
        (item) =>
          `<option value="${item.id}" ${account.avatar === item.id ? 'selected' : ''}>${item.name} · ${item.color}</option>`,
      )
      .join('')
    const ownedOptions = (type, defaultId, defaultName) =>
      [
        { id: defaultId, name: defaultName },
        ...cosmetics.filter((item) => item.type === type && inventory.owned.includes(item.id)),
      ]
        .map(
          ({ id, name }) =>
            `<option value="${id}" ${inventory.equipped[type] === id ? 'selected' : ''}>${name}</option>`,
        )
        .join('')
    table.showPanel(
      customize ? 'Customize' : 'Player profile',
      `
      <form id="lobbyProfileForm">
        <div id="starter-preview" class="starter-preview" aria-hidden="true"></div>
        ${customize ? '' : `<label>Display name<input name="name" maxlength="12" value="${escapeAttribute(account.name)}"></label>`}
        <label>Starter avatar<select name="avatar">${starterOptions}</select></label>
        ${
          customize
            ? `
          <label>Dice skin<select name="die">${ownedOptions('dice', 'ivory', 'Ivory')}</select></label>
          <label>Board theme<select name="board">${ownedOptions('board', 'classic', 'Classic Gold')}</select></label>
          <label>Room Skin<select name="arena">${table.themeNames.map((theme, index) => `<option value="${index}" ${startingTheme === index ? 'selected' : ''}>${theme}</option>`).join('')}</select></label>`
            : ''
        }
        <p id="profile-error" role="alert" hidden></p>
        <button class="gold" type="submit">${customize ? 'Equip look' : 'Save profile'}</button>
      </form>
      ${customize ? '<button id="openCollection">Browse collection</button>' : ''}`,
    )
    const form = document.forms.namedItem('lobbyProfileForm')
    const preview = document.getElementById('starter-preview')
    const fields = /** @type {HTMLFormControlsCollection & {
      name?: HTMLInputElement, avatar: HTMLSelectElement, arena?: HTMLSelectElement,
      die?: HTMLSelectElement, board?: HTMLSelectElement
    }} */ (form.elements)
    function previewAvatar() {
      const item = starter(fields.avatar.value)
      preview.textContent = item.icon
      preview.style.setProperty('--avatar-color', item.hex)
    }
    let equipped = false
    if (customize) {
      fields.die.onchange = () => table.previewDie(fields.die.value)
      fields.board.onchange = () => table.previewBoard(fields.board.value)
      fields.arena.onchange = () => table.previewTheme(Number(fields.arena.value))
      table.onPanelClose(() => {
        if (!equipped) {
          if (table.theme !== startingTheme) table.previewTheme(startingTheme)
          table.restoreLook()
        }
      })
      document.getElementById('openCollection').onclick = () => {
        table.closePanel()
        table.collection()
      }
    }
    fields.avatar.onchange = previewAvatar
    previewAvatar()
    form.onsubmit = async (event) => {
      event.preventDefault()
      const error = document.getElementById('profile-error')
      const name = fields.name?.value.trim() ?? account.name
      const owner = account
      const save = form.querySelector('button')
      save.disabled = true
      try {
        if (!playerNamePattern.test(name)) throw new Error('Enter a display name of 1–12 characters.')
        const avatar = fields.avatar.value
        const room = Number(fields.arena?.value)
        const cosmetics = customize ? { dice_skin: profileDice(fields.die.value), room_skin: roomKeys[room] } : {}
        const updated =
          !customize && name === account.name && avatar === account.avatar
            ? account
            : await authService.updateProfile(authService.current() ?? account, { name, avatar, ...cosmetics })
        if (account !== owner || !form.isConnected || !form.closest('dialog[open]')) return
        if (customize) {
          table.equipTable(room, fields.die.value, fields.board.value)
          equipped = true
        }
        table.closePanel()
        show(updated)
        root.querySelector('[data-action="profile"]')?.focus()
      } catch (failure) {
        error.textContent = message(failure, 'Could not save your profile.')
        error.hidden = false
      } finally {
        save.disabled = false
      }
    }
  }

  async function leaderboard() {
    const points = 1000 + snapshot().wins * 24
    /** @type {Array<[string, number]>} */
    const rivals = [
      ['Golden Pip', 1280],
      ['Moon Rabbit', 1210],
      ['Mint Milo', 1160],
      ['Neon Sunny', 1095],
      ['Star Hopper', 1040],
    ]
    const entries = [
      ...rivals.map(([name, score]) => ({ name, score, you: false })),
      { name: account.name, score: points, you: true },
    ].sort((a, b) => b.score - a.score)
    table.showPanel(
      'Leaderboard',
      `
      <p id="lobby-standings-source">Practice standings · Sample rivals and your local progress</p>
      <ol class="practice-leaderboard">${entries
        .map(
          ({ name, score, you }, i) => `
        <li class="${you ? 'your-rank' : ''}"><span>${i + 1}</span><strong>${escapeAttribute(name)}${you ? ' (you)' : ''}</strong><span>${score}</span></li>`,
        )
        .join('')}</ol>
      <button id="rankedBoard">Open ranked standings</button>`,
    )
    document.getElementById('rankedBoard').onclick = () => table.modes('', 'ranked')
    const source = document.getElementById('lobby-standings-source')
    const list = source.nextElementSibling
    try {
      const ranked = await authService.leaderboard()
      if (!list.isConnected) return
      source.textContent = 'Local standings · Ranked by wins, then XP'
      list.innerHTML = ranked.map((player, i) => {
        const you = player.id === account?.id
        return `<li ${you ? 'class="your-rank"' : ''}><span>${i + 1}</span>
          <strong>${escapeAttribute(player.display_name)}${you ? ' (you)' : ''}</strong>
          <span>${player.wins} wins · ${player.coins} coins</span></li>`
      }).join('')
    } catch {
      // Keep the local standings visible during offline play.
    }
  }

  function render() {
    const guest = account.kind === 'guest'
    const code = hostedDemo ? '' : inviteCode()
    const saved = table.readSave()
    const progress = snapshot()
    const resume = table.active || saved
    const avatar = starter(account.avatar)
    paint(
      root,
      Screen.HOME,
      `
      <div class="lobby-shell">
        <div class="lobby-nav">
          <div class="lobby-identity">
            <button class="lobby-profile-button" data-action="profile" style="--avatar-color:${avatar.hex}">
              <span class="starter-symbol" aria-hidden="true">${avatar.icon}</span>
              <span><strong class="profile-name"></strong><small>Level ${account.level ?? 1 + Math.floor(progress.games / 3)}${guest ? ' · Guest' : ''}</small></span>
            </button>
            ${guest ? '<button class="upgrade-link" data-action="upgrade">Upgrade Account</button>' : ''}
          </div>
          <div class="lobby-tools">
            <button class="lobby-wallet" data-action="collection" aria-label="Collection${account.coins !== undefined ? ', ' + account.coins + ' coins' : ', ' + progress.stars + ' Stars'}">${icon('Sparkles')} <span>${account.coins ?? progress.stars}</span></button>
            <button class="lobby-tool" data-action="sound" aria-label="Sound effects" title="Sound effects" aria-pressed="${localStorage.silent !== 'on'}">${icon(localStorage.silent === 'on' ? 'VolumeX' : 'Volume2')}</button>
            <button class="lobby-tool" data-action="music" aria-label="Lounge music" title="Lounge music" aria-pressed="${localStorage.music !== 'off'}">${icon('Music2')}</button>
            <button class="lobby-tool" data-action="settings" aria-label="Game settings" title="Game settings">${icon('Settings')}</button>
            <button class="lobby-tool" data-action="signout" aria-label="${guest ? 'Exit guest session' : 'Sign out'}" title="${guest ? 'Exit guest session' : 'Sign out'}">${icon('LogOut')}</button>
          </div>
        </div>
        <section class="lobby-hero" aria-labelledby="lobby-title">
          ${brand}
          <p class="lobby-kicker">${icon('Dices')} GAME LOBBY</p>
          <h1 id="lobby-title" tabindex="-1">The table<br>is <em>yours.</em></h1>
          ${
            code || resume
              ? `<div class="hero-actions">
            <button class="lobby-primary" data-action="${code && !table.online ? 'invite' : resume ? 'resume' : 'play'}">
              ${code && !table.online ? 'Open room invite' : resume ? 'Return to table' : 'Play now'} ${icon('ArrowRight')}
            </button>
            ${
              code && !table.online
                ? '<span class="lobby-caption">Room ' + code + '</span>'
                : saved
                  ? '<span class="lobby-caption">' + formats[saved.state.rules.format] + ' saved</span>'
                  : ''
            }
          </div>`
              : ''
          }
          <p class="lobby-error" id="lobby-error" role="alert" hidden></p>
        </section>
        <section class="lobby-modes" aria-label="Game modes">
          ${hostedDemo ? '' : modeCard('quick', 'Dices', 'Play Online', 'Classic, Quick or 2v2')}
          ${hostedDemo ? '' : modeCard('private', 'Users', 'Play with Friends', 'Create or join a private room')}
          ${modeCard('solo', 'Gamepad2', 'Vs. AI Bots', 'Practice solo at your pace')}
          ${modeCard('pass', 'House', 'Pass & Play', 'Share one device with 2–4 players')}
        </section>
        <nav class="lobby-dock" aria-label="Lobby navigation">
          <button data-action="home" aria-current="page">${icon('House')} Home</button>
          <button data-action="customize">${icon('Sparkles')} Customize</button>
          <button data-action="leaderboard">${icon('Crown')} Leaderboard</button>
          <button data-action="help">${icon('BookOpen')} How to Play</button>
        </nav>
      </div>`,
    )
    root.querySelector('.profile-name').textContent = account.name
    root.querySelector('h1').focus({ preventScroll: true })
  }

  root.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]')
    if (!button) return
    switch (button.dataset.action) {
      case 'resume': {
        const saved = table.readSave()
        if (table.active) table.open()
        else if (saved) table.resume(saved)
        else table.modes()
        break
      }
      case 'invite':
        table.invite(inviteCode())
        break
      case 'play':
      case 'quick':
        table.setup('quick')
        break
      case 'solo':
        table.setup('solo')
        break
      case 'pass':
        table.setup('pass')
        break
      case 'private':
        table.modes(inviteCode(), 'private')
        break
      case 'sound':
        table.toggleSound()
        button.setAttribute('aria-pressed', String(localStorage.silent !== 'on'))
        button.replaceChildren(createElement(localStorage.silent === 'on' ? VolumeX : Volume2))
        break
      case 'music':
        table.toggleMusic()
        button.setAttribute('aria-pressed', String(localStorage.music !== 'off'))
        break
      case 'home':
        root.scrollTop = 0
        break
      case 'help':
        table.help()
        break
      case 'profile':
        profilePanel()
        break
      case 'customize':
        profilePanel(true)
        break
      case 'leaderboard':
        leaderboard()
        break
      case 'settings':
        table.settings()
        break
      case 'collection':
        table.collection()
        break
      case 'upgrade':
        onUpgrade(account)
        break
      case 'signout': {
        table.signOut(async () => {
          button.disabled = true
          try {
            await authService.signOut(account)
            if (localStorage.playerName === account?.name) localStorage.removeItem('playerName')
            account = null
            onSignOut()
          } catch (error) {
            render()
            const indication = root.querySelector('#lobby-error')
            indication.textContent = message(
              error,
              'Could not sign out. Try again when the server is available.',
            )
            indication.hidden = false
          } finally {
            button.disabled = false
          }
        })
        break
      }
    }
  })
  addEventListener('ludo-profile-updated', event => {
    if (account?.id !== event.detail.id || document.body.dataset.screen !== Screen.HOME) return
    const wallet = root.querySelector('.lobby-wallet')
    if (wallet) {
      wallet.querySelector('span').textContent = event.detail.coins
      wallet.setAttribute('aria-label', 'Collection, ' + event.detail.coins + ' coins')
    }
    const level = root.querySelector('.lobby-profile-button small')
    if (level) level.textContent = 'Level ' + event.detail.level + (event.detail.kind === 'guest' ? ' · Guest' : '')
  })

  return { show }
}
