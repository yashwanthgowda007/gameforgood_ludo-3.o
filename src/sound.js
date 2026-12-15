let ctx,
  enabled = localStorage.silent !== 'on',
  musicGain,
  nextBeat = 0,
  beat = 0,
  intense = false,
  lastVibration = 0
const modes = {
  release: [14, 8],
  bounce: [9, 5],
  six: [20, 9],
  capture: [23, 12],
  win: [30, 14],
  step: [5, 3],
}
function audioContext() {
  if (!ctx) {
    const Audio = window.AudioContext || /** @type {Window & {webkitAudioContext?: typeof AudioContext}} */ (window).webkitAudioContext
    if (!Audio) return null
    ctx = new Audio()
    musicGain = ctx.createGain()
    musicGain.gain.value = localStorage.music === 'off' ? 0 : 0.105
    musicGain.connect(ctx.destination)
  }
  return ctx
}
export function haptic(name) {
  if (localStorage.haptics === 'off') return
  const now = performance.now()
  if (now - lastVibration < 65 && name !== 'capture') return
  lastVibration = now
  const pattern = modes[name]
  if (!pattern) return
  try {
    navigator.vibrate?.(pattern)
  } catch {}
  let pads
  try {
    pads = navigator.getGamepads?.() ?? []
  } catch {
    // Embedded browsers can expose the API while blocking controller access.
    return
  }
  for (const pad of pads) {
    const actuator = pad?.vibrationActuator
    if (!actuator?.playEffect) continue
    const strength = name === 'capture' || name === 'win' ? 0.48 : name === 'six' ? 0.24 : 0.15
    try {
      actuator
        .playEffect('dual-rumble', {
          duration: pattern[0] + pattern[1],
          strongMagnitude: strength,
          weakMagnitude: strength * 0.65,
        })
        .catch(() => {})
    } catch {}
  }
}
function tone(from, to, length, volume, delay = 0, type = 'sine') {
  if (!ctx || !enabled) return
  const start = ctx.currentTime + delay
  const osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, start)
  if (from !== to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + length)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  osc.connect(gain).connect(ctx.destination)
  osc.start(start)
  osc.stop(start + length)
}
function clatter(speed = 1) {
  if (!ctx || !enabled) return
  const scale = Math.max(0.25, Math.min(1.35, speed / 8))
  const duration = 0.035 + scale * 0.027
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++)
    samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length)
  const noise = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain()
  noise.buffer = buffer
  filter.type = 'bandpass'
  filter.frequency.value = speed > 8 ? 1450 : 740
  filter.Q.value = 0.7
  gain.gain.value = Math.min(0.14, 0.035 + scale * 0.055)
  noise.connect(filter).connect(gain).connect(ctx.destination)
  noise.start()
}
function voice(shape = 'cheer') {
  if (!ctx || !enabled) return
  const now = ctx.currentTime,
    cheer = shape === 'cheer',
    length = cheer ? 0.36 : 0.23
  const osc = ctx.createOscillator(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(cheer ? 210 : 340, now)
  osc.frequency.exponentialRampToValueAtTime(cheer ? 410 : 160, now + length)
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(cheer ? 720 : 1050, now)
  filter.frequency.exponentialRampToValueAtTime(cheer ? 1350 : 620, now + length)
  filter.Q.value = 2.1
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.015, now + 0.025)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + length)
  osc.connect(filter).connect(gain).connect(ctx.destination)
  osc.start()
  osc.stop(now + length)
}
function chord() {
  if (!ctx || !musicGain || localStorage.music === 'off') return
  const sequence = [
    [130.81, 164.81, 196, 246.94],
    [110, 130.81, 164.81, 220],
    [87.31, 110, 130.81, 174.61],
    [98, 123.47, 146.83, 196],
  ]
  const notes = sequence[Math.floor(beat / 4) % sequence.length]
  const now = ctx.currentTime,
    period = intense ? 1.72 : 2.2
  for (const [i, hz] of notes.entries()) {
    const osc = ctx.createOscillator(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    osc.type = i === 0 ? 'sine' : 'triangle'
    osc.frequency.value = hz * (intense && i === 3 ? 1.5 : 1)
    filter.type = 'lowpass'
    filter.frequency.value = intense ? 1050 : 580
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(i === 0 ? 0.026 : 0.014, now + 0.34)
    gain.gain.setValueAtTime(i === 0 ? 0.026 : 0.014, now + period * 0.64)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + period)
    osc.connect(filter).connect(gain).connect(musicGain)
    osc.start(now)
    osc.stop(now + period + 0.025)
  }
  if (intense && beat % 2 === 0) tone(523, 392, 0.44, 0.019, 0.08, 'sine')
  beat++
  nextBeat = now + period
}
function startMusic() {
  if (!ctx || ctx.state !== 'running' || localStorage.music === 'off') return
  musicGain.gain.cancelScheduledValues(ctx.currentTime)
  musicGain.gain.setTargetAtTime(0.105, ctx.currentTime, 0.45)
  if (!nextBeat || nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.15
}
export function unlock() {
  audioContext()
    ?.resume()
    .then(startMusic)
    .catch(() => {})
}
export function setMusic(on) {
  localStorage.music = on ? 'on' : 'off'
  if (!ctx) return
  musicGain.gain.cancelScheduledValues(ctx.currentTime)
  musicGain.gain.setTargetAtTime(on ? 0.105 : 0, ctx.currentTime, 0.18)
  if (on) startMusic()
}
export function setTension(value) {
  intense = value
  if (value) startMusic()
}
export function play(name, value) {
  if (name === 'release') haptic('release')
  if (name === 'bounce') haptic('bounce')
  if (name === 'six') haptic('six')
  if (name === 'capture') haptic('capture')
  if (!ctx || !enabled) return
  if (name === 'bounce') {
    clatter(value)
    tone(310 + value * 35, 76, 0.073, 0.13, 0, 'triangle')
    tone(1060 + value * 40, 240, 0.045, 0.074, 0.025, 'triangle')
  } else if (name === 'shake') {
    tone(812, 271, 0.07, 0.067, 0, 'triangle')
    tone(1236, 730, 0.035, 0.036, 0.039)
  } else if (name === 'six') {
    ;[523, 659, 784].forEach((note, i) => tone(note, note, 0.34, 0.085, i * 0.075))
  } else if (name === 'release' || name === 'throw') {
    tone(212, 760, 0.24, 0.044, 0, 'triangle')
    clatter(4)
  } else if (name === 'step') {
    tone(1240, 520, 0.027, 0.08, 0, 'triangle')
    tone(408, 145, 0.052, 0.085)
  } else if (name === 'capture') {
    tone(680, 152, 0.17, 0.12, 0, 'triangle')
    tone(177, 74, 0.13, 0.17, 0.012)
    voice('gasp')
    clatter(5)
  } else if (name === 'cheer' || name === 'gasp' || name === 'chuckle') {
    voice(name === 'cheer' ? 'cheer' : 'gasp')
  } else if (name === 'bonus' || name === 'win') {
    if (name === 'win') haptic('win')
    const notes = name === 'bonus' ? [523, 659, 784] : [523, 659, 784, 1046, 784, 1046]
    notes.forEach((note, i) => tone(note, note, 0.4, 0.09, i * 0.11))
    if (name === 'win') voice('cheer')
  } else tone(580, 320, 0.11, 0.09)
}
setInterval(() => {
  if (ctx?.state === 'running' && localStorage.music !== 'off' && ctx.currentTime >= nextBeat) chord()
}, 120)
export function setEffects(on) {
  enabled = on
  localStorage.silent = on ? 'off' : 'on'
}
