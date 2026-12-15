import {
  Apple,
  ArrowRight,
  BookOpen,
  Crown,
  Dices,
  Gamepad2,
  House,
  LogOut,
  Music2,
  Settings,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  createElement,
} from 'lucide'
import { appScreen } from './app-screen.js'

const icons = {
  Apple,
  ArrowRight,
  BookOpen,
  Crown,
  Dices,
  Gamepad2,
  House,
  LogOut,
  Music2,
  Settings,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
}
export const icon = (name) => `<i data-lobby-icon="${name}" aria-hidden="true"></i>`
export const brand = '<span class="lobby-brand"><span>LUDO</span><b>3.0</b></span>'
export const inviteCode = () => {
  const code = new URLSearchParams(location.search).get('room')
  return /^\d{6}$/.test(code) ? code : ''
}

export function paint(root, screen, html) {
  appScreen.go(screen)
  root.innerHTML = html
  root.scrollTop = 0
  for (const placeholder of root.querySelectorAll('[data-lobby-icon]')) {
    const svg = createElement(icons[placeholder.dataset.lobbyIcon])
    svg.setAttribute('aria-hidden', 'true')
    placeholder.replaceWith(svg)
  }
}

export function message(error, fallback) {
  return error instanceof TypeError || error instanceof SyntaxError || error.name === 'TimeoutError'
    ? fallback
    : error.message
}

export const playerNamePattern = /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,11}$/u
export const escapeAttribute = (value) =>
  String(value).replace(/[&"<>]/g, (char) => '&#' + char.charCodeAt(0) + ';')
