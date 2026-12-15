import { starter, starters } from './starter-avatars.js'
import { backend, BackendUnavailable } from './backend-api.js'

const sessionKey = 'ludo3.auth.profile.v1'
const accountsKey = 'ludo3.auth.mockAccounts.v1'
const encoder = new TextEncoder()

function read(storage, key) {
  try {
    return JSON.parse(storage.getItem(key))
  } catch {
    return null
  }
}

async function passwordVerifier(password, salt) {
  if (!crypto.subtle) throw new Error('Local accounts require localhost or HTTPS. Guest play is available.')
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const hash = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations: 210_000,
  }, key, 256)
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const localMockAuth = {
  id: 'local',
  restore(profile) { return profile },
  async register({ name, email, password, avatar }) {
    const address = email.trim().toLowerCase()
    const displayName = name.trim()
    if (!displayName) throw new Error('Enter a player name.')
    const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    const verifier = await passwordVerifier(password, salt)
    const users = read(localStorage, accountsKey) ?? []
    if (users.some((user) => user.email === address)) throw new Error('This device already has an account for that email.')
    if (users.some((user) => user.name.toLowerCase() === displayName.toLowerCase()))
      throw new Error('That player name is already in use.')
    const profile = { name: displayName, avatar: starter(avatar).id }
    localStorage.setItem(accountsKey, JSON.stringify([...users, { ...profile, email: address, salt, verifier }]))
    return profile
  },
  async signIn({ identifier, password }) {
    const identity = identifier.trim().toLowerCase()
    const users = read(localStorage, accountsKey) ?? []
    const matches = users.filter((user) => identity.includes('@') ? user.email === identity : user.name.toLowerCase() === identity)
    if (matches.length > 1) throw new Error('More than one account uses that name. Sign in with your email.')
    const [user] = matches
    if (!user || await passwordVerifier(password, user.salt) !== user.verifier)
      throw new Error('Email, username or password is incorrect.')
    return { name: user.name, avatar: user.avatar }
  },
  update(profile, changes) {
    const users = read(localStorage, accountsKey) ?? []
    const index = users.findIndex((user) => user.name === profile.name)
    if (index < 0) throw new Error('Sign in again before editing this account.')
    if (users.some((user, i) => i !== index && user.name.toLowerCase() === changes.name.toLowerCase()))
      throw new Error('That player name is already in use.')
    const updated = { name: changes.name, avatar: starter(changes.avatar).id }
    users[index] = { ...users[index], ...updated }
    localStorage.setItem(accountsKey, JSON.stringify(users))
    return updated
  },
  signOut() {},
}

const outboxKey = 'ludo3.sqlite.match-outbox'
const updatesKey = 'ludo3.sqlite.profile-outbox'
const current = () => read(sessionStorage, sessionKey) ?? read(localStorage, sessionKey)
const remembered = () => !read(sessionStorage, sessionKey)
let revision = 0
let syncing = null

function save(profile, remember = true) {
  const storage = remember ? localStorage : sessionStorage
  const other = remember ? sessionStorage : localStorage
  storage.setItem(sessionKey, JSON.stringify(profile))
  other.removeItem(sessionKey)
  return profile
}

function fromServer(profile, token) {
  return { ...profile, name: profile.display_name, avatar: starter(profile.avatar_id).id,
    kind: profile.is_guest ? 'guest' : 'account', provider: 'sqlite', token }
}

function localProfile(profile, kind, remember = true) {
  return save({ ...profile, kind, provider: 'local' }, remember)
}

async function signInWith(path, data, fallback, remember = true, token) {
  const attempt = ++revision
  try {
    const result = await backend(path, { method: 'POST', data, token })
    const profile = fromServer(result.profile, result.token)
    if (attempt === revision) save(profile, remember)
    return profile
  } catch (error) {
    if (!(error instanceof BackendUnavailable) || !fallback) throw error
    const profile = await fallback()
    if (attempt === revision) save(profile, remember)
    return profile
  }
}

function updateCache(user, token, profile) {
  const before = current()
  if (before?.id !== user || before.token !== token) return
  const next = fromServer(profile, token)
  save(next, remembered())
  dispatchEvent(new CustomEvent('ludo-profile-updated', { detail: next }))
  return next
}

async function flush() {
  const profile = current()
  if (profile?.provider !== 'sqlite') return
  if (syncing) return syncing
  const { id, token } = profile
  syncing = (async () => {
    const patches = read(localStorage, updatesKey) ?? {}
    const patch = patches[id]
    if (patch) {
      const updated = await backend('/profile/' + id, { method: 'PATCH', data: patch, token })
      const latest = read(localStorage, updatesKey) ?? {}
      if (JSON.stringify(latest[id]) === JSON.stringify(patch)) {
        delete latest[id]
        localStorage.setItem(updatesKey, JSON.stringify(latest))
      }
      updateCache(id, token, updated)
    }
    const jobs = read(localStorage, outboxKey) ?? []
    for (const job of jobs.filter(job => job.user === id)) {
      if (current()?.token !== token) break
      const discard = () => localStorage.setItem(outboxKey, JSON.stringify(
        (read(localStorage, outboxKey) ?? []).filter(item => item.user !== id || item.match.id !== job.match.id)))
      try {
        const result = await backend('/matches/complete', { method: 'POST', data: job.match, token })
        discard()
        updateCache(id, token, result.profile)
      } catch (error) {
        if (error.status === 409 || error.status === 422) discard()
        else throw error
      }
    }
  })().catch(() => {}).finally(() => { syncing = null })
  return syncing
}

export const authService = {
  current,
  async restore() {
    const restoring = revision
    const saved = current()
    if (saved?.provider === 'sqlite') {
      try {
        const fresh = await backend('/profile/' + saved.id, { token: saved.token })
        if (restoring !== revision) return null
        const patch = (read(localStorage, updatesKey) ?? {})[saved.id]
        const restored = save(fromServer({ ...fresh, ...patch }, saved.token), remembered())
        void flush()
        return restored
      } catch (error) {
        if (restoring !== revision) return null
        if (error instanceof BackendUnavailable) return current()
        if (error.status === 401) await this.signOut(saved)
        return null
      }
    }
    if (saved?.kind === 'guest' && saved.name !== 'Guest') return saved
    if (saved?.kind === 'guest' || (!saved && sessionStorage.getItem('ludoGuest') === '1')) {
      sessionStorage.removeItem('ludoGuest')
      return this.guest()
    }
    return saved
  },
  async guest() {
    const [number, avatar] = crypto.getRandomValues(new Uint16Array(2))
    const fallback = { kind: 'guest', provider: 'local', name: `Guest_${1000 + number % 9000}`, avatar: starters[avatar % starters.length].id }
    return signInWith('/auth/guest', { avatar_id: fallback.avatar }, () => fallback)
  },
  async updateProfile(profile, changes) {
    if (profile.provider === 'sqlite') {
      const patch = {
        ...(changes.name !== undefined ? { display_name: changes.name } : {}),
        ...(changes.avatar !== undefined ? { avatar_id: changes.avatar } : {}),
        ...(changes.dice_skin !== undefined ? { dice_skin: changes.dice_skin } : {}),
        ...(changes.room_skin !== undefined ? { room_skin: changes.room_skin } : {}),
      }
      try {
        const updated = await backend('/profile/' + profile.id, { method: 'PATCH', data: patch, token: profile.token })
        const queued = read(localStorage, updatesKey) ?? {}
        if (queued[profile.id]) {
          for (const key of Object.keys(patch)) delete queued[profile.id][key]
          if (!Object.keys(queued[profile.id]).length) delete queued[profile.id]
          localStorage.setItem(updatesKey, JSON.stringify(queued))
        }
        return updateCache(profile.id, profile.token, updated) ?? fromServer(updated, profile.token)
      } catch (error) {
        if (!(error instanceof BackendUnavailable)) throw error
        const queued = read(localStorage, updatesKey) ?? {}
        queued[profile.id] = { ...queued[profile.id], ...patch }
        localStorage.setItem(updatesKey, JSON.stringify(queued))
        if (current()?.id === profile.id)
          return updateCache(profile.id, profile.token, { ...current(), ...patch })
        return fromServer({ ...profile, ...patch }, profile.token)
      }
    }
    const updated = profile.kind === 'guest' ? profile : await localMockAuth.update(profile, changes)
    return localProfile({ ...profile, ...updated, ...changes }, profile.kind, remembered())
  },
  register(fields, guestProfile) {
    const { name, email, password, avatar } = fields
    const data = { display_name: name, email, password, avatar_id: avatar }
    if (guestProfile?.provider === 'sqlite')
      return signInWith('/auth/upgrade-guest', data, null, true, guestProfile.token)
    return signInWith('/auth/register', data, async () => ({
      ...await localMockAuth.register(fields), kind: 'account', provider: 'local',
    }))
  },
  signIn(fields) {
    const { identifier, password } = fields
    return signInWith('/auth/login', { identifier, password }, async () => ({
      ...await localMockAuth.signIn(fields), kind: 'account', provider: 'local',
    }), fields.remember !== false)
  },
  async socialSignIn(network) {
    return { notice: `${network} sign-in is coming soon.` }
  },
  async signOut(profile) {
    revision++
    localStorage.removeItem(sessionKey)
    sessionStorage.removeItem(sessionKey)
    sessionStorage.removeItem('ludoGuest')
    if (profile?.token) await backend('/auth/logout', { method: 'POST', token: profile.token }).catch(() => {})
  },
  async leaderboard() {
    await flush()
    return backend('/leaderboard')
  },
  completeMatch(match, profile = current()) {
    if (profile?.provider !== 'sqlite' || profile.id !== current()?.id) return
    const jobs = read(localStorage, outboxKey) ?? []
    if (!jobs.some(job => job.user === profile.id && job.match.id === match.id)) {
      localStorage.setItem(outboxKey, JSON.stringify([...jobs, { user: profile.id, match }]))
    }
    void flush()
  },
}

addEventListener('online', () => { void flush() })
