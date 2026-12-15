import { Screen } from './app-screen.js'
import {
  brand,
  escapeAttribute,
  icon,
  inviteCode,
  message,
  paint,
  playerNamePattern,
} from './screen-ui.js'
import { starter, starters } from './starter-avatars.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function createLoginScreen({ root, authService, onAuthenticated }) {
  let registering = false
  let upgradeProfile = null
  let revision = 0

  function finish(profile) {
    upgradeProfile = null
    onAuthenticated(profile)
  }

  function validate(data) {
    if (registering) {
      if (!playerNamePattern.test(data.name.trim()))
        return [
          'name',
          'Enter a display name of 1–12 characters. Use letters, numbers, spaces, dots, hyphens or underscores.',
        ]
      if (!emailPattern.test(data.email.trim())) return ['email', 'Enter a valid email address.']
    } else {
      const value = data.identifier.trim()
      if (!value) return ['identifier', 'Enter your email or username.']
      if (value.includes('@') ? !emailPattern.test(value) : !playerNamePattern.test(value))
        return ['identifier', 'Enter a valid email address or username.']
    }
    if (!data.password) return ['password', 'Enter your password.']
    if (registering && data.password.length < 8)
      return ['password', 'Use at least 8 characters for your password.']
    if (registering && data.password !== data.confirm) return ['confirm', 'Your passwords do not match.']
    return null
  }

  function render(focus = true) {
    const code = inviteCode()
    const avatar = starter(upgradeProfile ? upgradeProfile.avatar : null)
    paint(
      root,
      Screen.LOGIN,
      `
      <div class="arrival">
        <section class="access-card" aria-labelledby="access-title">
          <header class="access-brand">
            <h1 id="access-title" tabindex="-1">${brand}</h1>
            <p>Step up to the table</p>
          </header>
          ${code ? '<p class="access-invite">Your room invite is ready after you enter.</p>' : ''}
          <div class="auth-tabs" role="group" aria-label="Account options">
            <button type="button" data-auth="login" aria-pressed="${!registering}">Login</button>
            <button type="button" data-auth="signup" aria-pressed="${registering}">Sign Up</button>
          </div>
          <form id="account-form" novalidate class="${registering ? 'signup-form' : ''}">
            ${
              registering
                ? `
              <label>Display name<input name="name" autocomplete="nickname" maxlength="12" required placeholder="Your table name" value="${upgradeProfile ? escapeAttribute(upgradeProfile.name) : ''}"></label>
              <label>Email<input name="email" type="email" autocomplete="email" maxlength="254" required placeholder="you@example.com"></label>
            `
                : '<label>Email or username<input name="identifier" autocomplete="username" autocapitalize="off" maxlength="254" required placeholder="you@example.com or Pip"></label>'
            }
            <label>Password<input name="password" type="password" autocomplete="${registering ? 'new-password' : 'current-password'}" maxlength="128" required placeholder="${registering ? 'At least 8 characters' : 'Your password'}"></label>
            ${
              registering
                ? `
              <label>Confirm password<input name="confirm" type="password" autocomplete="new-password" maxlength="128" required placeholder="Repeat your password"></label>
              <fieldset class="starter-picker"><legend>Starter avatar &amp; color</legend>
                <div>${starters
                  .map(
                    (item) => `
                  <label style="--avatar-color:${item.hex}">
                    <input type="radio" name="avatar" value="${item.id}" ${avatar.id === item.id ? 'checked' : ''}>
                    <span class="starter-symbol" aria-hidden="true">${item.icon}</span><span>${item.name}<small>${item.color}</small></span>
                  </label>`,
                  )
                  .join('')}
                </div>
              </fieldset>
            `
                : '<label class="remember-me"><input name="remember" type="checkbox" checked> Remember me</label>'
            }
            <p class="lobby-error" role="alert" id="access-error" hidden></p>
            <button class="lobby-primary" type="submit">${registering ? 'Create account' : 'Sign In'} ${icon('ArrowRight')}</button>
          </form>
          <button type="button" id="guest-entry" class="lobby-secondary">${icon('Gamepad2')} ${upgradeProfile ? 'Back to my guest profile' : 'Continue as Guest'}</button>
          <div class="social-auth" aria-label="Social sign-in">
            <button type="button" data-provider="Google"><span class="google-mark" aria-hidden="true">G</span> Continue with Google</button>
            <button type="button" data-provider="Apple">${icon('Apple')} Continue with Apple</button>
          </div>
          <p class="auth-notice" id="auth-notice" role="status" hidden></p>
        </section>
      </div>`,
    )
    const form = root.querySelector('form')
    const error = root.querySelector('#access-error')
    for (const tab of root.querySelectorAll('[data-auth]'))
      tab.onclick = () => {
        const next = tab.dataset.auth === 'signup'
        if (next === registering) return
        revision++
        registering = next
        render(false)
        root.querySelector('[aria-pressed="true"]').focus()
      }
    for (const button of root.querySelectorAll('[data-provider]'))
      button.onclick = async () => {
        const attempt = ++revision
        const notice = root.querySelector('#auth-notice')
        try {
          const result = await authService.socialSignIn(button.dataset.provider)
          if (attempt !== revision) return
          if (result.profile) finish(result.profile)
          else {
            notice.textContent = result.notice
            notice.hidden = false
          }
        } catch (error) {
          if (attempt !== revision) return
          notice.textContent = message(error, 'Social sign-in is unavailable.')
          notice.hidden = false
        }
      }
    const guestButton = root.querySelector('#guest-entry')
    guestButton.onclick = async () => {
      const attempt = ++revision
      guestButton.disabled = true
      try {
        const profile = upgradeProfile ?? await authService.guest()
        if (attempt === revision) finish(profile)
      } catch (failure) {
        if (attempt !== revision) return
        error.textContent = message(failure, 'Could not start a guest session.')
        error.hidden = false
      } finally {
        guestButton.disabled = false
      }
    }
    form.onsubmit = async (event) => {
      event.preventDefault()
      const data = Object.fromEntries(new FormData(form))
      const previous = form.querySelector('[aria-invalid]')
      previous?.removeAttribute('aria-invalid')
      previous?.removeAttribute('aria-describedby')
      const invalid = validate(data)
      if (invalid) {
        const [field, notice] = invalid
        const input = form.elements.namedItem(field)
        error.textContent = notice
        error.hidden = false
        input.setAttribute('aria-invalid', 'true')
        input.setAttribute('aria-describedby', 'access-error')
        input.focus()
        return
      }
      const attempt = ++revision
      const buttons = root.querySelectorAll('button')
      buttons.forEach((button) => (button.disabled = true))
      error.hidden = true
      try {
        delete data.confirm
        const profile = await (registering
          ? authService.register(data, upgradeProfile)
          : authService.signIn({ ...data, remember: data.remember === 'on' }))
        if (attempt === revision) finish(profile)
      } catch (failure) {
        if (attempt !== revision) return
        error.textContent = message(
          failure,
          'The account server is unavailable. You can continue as a guest.',
        )
        error.hidden = false
      } finally {
        buttons.forEach((button) => (button.disabled = false))
      }
    }
    if (focus) root.querySelector('h1').focus()
  }

  return {
    show({ profile = null, focus = true } = {}) {
      revision++
      upgradeProfile = profile
      registering = Boolean(profile)
      render(focus)
    },
    async restore() {
      const attempt = revision
      const profile = await authService.restore()
      if (profile && attempt === revision) finish(profile)
    },
  }
}
