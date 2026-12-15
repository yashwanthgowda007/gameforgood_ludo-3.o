export const Screen = Object.freeze({
  LOGIN: 'login',
  HOME: 'home',
  SETUP: 'setup',
  PLAYING: 'playing',
})

/** @typedef {(typeof Screen)[keyof typeof Screen]} ScreenName */
/** @type {Record<ScreenName, ScreenName[]>} */
const transitions = {
  [Screen.LOGIN]: [Screen.HOME],
  [Screen.HOME]: [Screen.LOGIN, Screen.SETUP, Screen.PLAYING],
  [Screen.SETUP]: [Screen.HOME, Screen.LOGIN, Screen.PLAYING],
  [Screen.PLAYING]: [Screen.HOME],
}

/** @type {ScreenName} */
let current = Screen.LOGIN

export const appScreen = {
  get current() { return current },
  get playing() { return current === Screen.PLAYING },
  /** @param {ScreenName} next */
  go(next) {
    if (next === current) return
    if (!transitions[current].includes(next)) throw new Error(`Invalid screen transition: ${current} → ${next}`)
    current = next
    const playing = this.playing
    document.body.dataset.screen = current
    document.getElementById('entrance').hidden = playing
    document.getElementById('table-ui').inert = !playing
  },
}
