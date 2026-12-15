import * as T from 'three'
import { cues, tension, emotes } from './personality.js'
import { character } from './players.js'
import { makeBoard, pawn } from './board.js'
import { createRoomManager, themes } from './room-manager.js'
import { fireflies } from './forest.js'
import { pi, ball, light } from './art.js'
import { colors, coords, index, legal, fresh } from './rules.js'
import { throwView } from './throw.js'
import { pawnMotion } from './pawn-motion.js'
import { director, focusTime } from './director.js'
import { focusLens } from './lens.js'
import { sign } from './dice.js'
import { appScreen } from './app-screen.js'
import { boardEvents } from './board-events.js'

export function stage(canvas, tags, onPick, sound, onPreview, onTension) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(29.6, 1, 0.5, 92)
  const ambient = new T.HemisphereLight(0xfff5fa, 0xffc1c1, 1.43)
  scene.add(ambient)
  const key = new T.DirectionalLight(0xffe6bd, 1.91)
  key.position.set(-8, 18, 5)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  renderer.shadowMap.autoUpdate = false
  Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 48 })
  key.shadow.bias = -0.0002
  key.shadow.normalBias = 0.028
  scene.add(key)
  const rim = new T.DirectionalLight(0xd5eaff, 1.49)
  rim.position.set(5, 6, -7)
  scene.add(rim)
  const pendant = new T.SpotLight(0xfff0d5, .68, 34, .67, .65, 0)
  pendant.position.set(0, 16, 0)
  scene.add(pendant, pendant.target)
  const rooms = createRoomManager(localStorage.arena)
  const qualities = { low: 0.72, balanced: 1, high: 1.25 }
  let quality = Object.hasOwn(qualities, localStorage.graphicsQuality) ? localStorage.graphicsQuality : 'balanced'
  const rt = new T.WebGLRenderTarget(1, 1, { colorSpace: T.SRGBColorSpace })
  const motes = fireflies(scene)
  const illuminate = makeBoard(scene)
  const players = colors.map((_, p) => character(scene, p))
  const bubbles = tags.map((tag) => tag.querySelector('em'))
  let risk = [-1, -1, -1, -1],
    shadowTime = 0
  const pieces = colors.map((_, p) => Array.from({ length: 4 }, () => pawn(scene, p)))
  const dice = throwView(scene, sound)
  const drawBoardEvent = boardEvents(scene, pieces)
  const tokens = pawnMotion(scene, pieces, sound)
  const watchPosition = new T.Vector3()
  const bursts = Array.from({ length: 44 }, (_, i) => {
    const m = ball(scene, light(colors[i % 4]), 0, 0, 0, 0.079)
    m.visible = false
    m.castShadow = false
    return m
  })
  let state = fresh(),
    started = 0,
    hover = null,
    pinned = null,
    allowed = [],
    burstTime = -10,
    burstPoint,
    pace = 1
  tokens.reset(state)
  const cameraRig = director(camera, canvas, (e) => state.phase === 'roll' && onDie(e))
  let endgame = false
  const renderFocus = focusLens(renderer, camera)
  let backdrop,
    refreshBackdrop = true
  function applyRoom() {
    const lighting = rooms.lighting
    backdrop = rooms.room
    ambient.intensity = lighting.fill
    pendant.color.set(lighting.shade)
    rim.color.set(lighting.rim)
    refreshBackdrop = true
  }
  applyRoom()
  if (window.requestIdleCallback) window.requestIdleCallback(() => rooms.preload())
  let width, height, thin, viewTop
  const project = (v) => {
    const projected = v.clone().project(camera)
    return [((projected.x + 1) * width) / 2, viewTop + ((1 - projected.y) * height) / 2]
  }
  let logo, nav, controlsTop
  const labelWidths = tags.map(() => 0)
  const labelObserver = new ResizeObserver((entries) => {
    for (const entry of entries)
      labelWidths[tags.indexOf(entry.target)] = entry.borderBoxSize?.[0]?.inlineSize ?? entry.target.getBoundingClientRect().width
  })
  tags.forEach((tag) => labelObserver.observe(tag))
  function layout() {
    logo = document.querySelector('h1').getBoundingClientRect()
    nav = document.querySelector('header nav').getBoundingClientRect()
    controlsTop = document.querySelector('#controls').getBoundingClientRect().top
    const bounds = canvas.getBoundingClientRect()
    width = bounds.width
    height = bounds.height
    viewTop = bounds.top
    const aspect = width / height
    thin = width / innerHeight < 1.08
    const dist = 37.5,
      viewH = thin ? Math.max(34, 20.52 / aspect) : Math.max(19.96, 30.23 / aspect)
    camera.aspect = aspect
    camera.fov = (2 * Math.atan(viewH / 2 / dist) * 180) / pi
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min((thin ? 1.15 : 1.5) * qualities[quality], devicePixelRatio, 1650 * qualities[quality] / Math.max(width, height)))
    renderer.setSize(width, height, false)
    renderer.getDrawingBufferSize(cameraSize)
    rt.setSize(Math.round(cameraSize.x * 0.96), Math.round(cameraSize.y * 0.96))
    refreshBackdrop = true
    scene.background = rt.texture
    renderer.shadowMap.needsUpdate = true

    players.forEach(({ root }, p) => {
      const [sx, sz] = sign[p]
      root.scale.setScalar(thin ? 0.81 : 1)
      root.position.set(
        thin ? sx * 4.91 : sx * 10.82,
        -1.54,
        thin ? (sz === -1 ? -10.92 : 10.67) : sz * 5.52,
      )
    })
  }
  function updateTags(shot) {
    const diePoint = state.phase === 'roll' && dice.die.visible ? project(dice.die.position) : null
    players.forEach(({ root }, p) => {
      const sz = sign[p][1],
        sx = sign[p][0]
      const pos = root.localToWorld(new T.Vector3(0, 0, 1.736))
      const projected = pos.clone().project(camera)
      const offscreen = Math.abs(projected.x) > 1.03 || Math.abs(projected.y) > 0.97 || projected.z > 1
      tags[p].style.visibility = offscreen ? 'hidden' : 'visible'
      const [x, y] = project(pos)
      const sideLabel = thin && sz < 0 && shot === 'table'
      const clearance = (labelWidths[p] || 60) / 2 + 4
      const offset = sideLabel ? sx * height * 0.108 : 0
      let left = Math.max(clearance, Math.min(width - clearance, x + offset))
      if (thin && shot === 'table')
        left = sx < 0 ? Math.min(left, width / 2 - clearance) : Math.max(left, width / 2 + clearance)
      let top = y + (sideLabel ? -Math.max(55, height * 3.9 / Math.max(34, 20.52 / camera.aspect)) : thin ? 7 : 0)
      if (thin) top = Math.max(nav.bottom + 20, Math.min(controlsTop - 22, top))
      if (diePoint && Math.abs(diePoint[1] - top) < 34 && Math.abs(diePoint[0] - left) < clearance + 24) {
        const [dieX] = diePoint
        const right = dieX < width / 2
        left = Math.max(clearance, Math.min(width - clearance, dieX + (right ? 1 : -1) * (clearance + 24)))
      }
      tags[p].style.left = left + 'px'
      tags[p].style.top = top + 'px'
    })
  }
  const cameraSize = new T.Vector2()
  addEventListener('resize', layout)
  new ResizeObserver(() => {
    const bounds = canvas.getBoundingClientRect()
    if (bounds.width !== width || bounds.height !== height || bounds.top !== viewTop) layout()
  }).observe(canvas)
  document.fonts.ready.then(() => {
    logo = document.querySelector('h1').getBoundingClientRect()
    nav = document.querySelector('header nav').getBoundingClientRect()
  })
  layout()

  const time = () => performance.now() / 1000
  function setState(s, canMove, bot, offset = 0, newMatch = false) {
    pace = s.event?.pace ?? (bot ? 1.45 : 1)
    renderer.shadowMap.needsUpdate = true
    state = s
    players.forEach(({ root }, p) => {
      root.visible = s.pieces[p].length > 0
    })
    risk = s.phase === 'won' ? [-1, -1, -1, -1] : tension(s.pieces, s.rules)
    endgame = s.pieces.some((row, p) => {
      const previous = [...row]
      if (s.phase === 'moving' && s.event.to === 56 && s.event.p === p)
        previous[s.event.i] = s.event.from
      return previous.filter((v) => v === 56).length >= 3
    })
    const t = time()
    started = t + offset
    if (newMatch) {
      cameraRig.reset()
      illuminate.resetFocus()
      burstTime = -Infinity
      burstPoint = null
      bursts.forEach((particle) => (particle.visible = false))
      players.forEach((actor) => actor.react(null, t))
      bubbles.forEach((el) => {
        el.getAnimations().forEach((animation) => animation.cancel())
        el.textContent = ''
        el.removeAttribute('aria-label')
        el.style.removeProperty('left')
        el.style.removeProperty('top')
      })
    }
    onTension?.(endgame && s.phase !== 'won')
    allowed = s.phase === 'choose' && canMove ? legal(s) : []
    dice.begin(s, newMatch)
    hover = pinned = null
    canvas.style.cursor = ''
    tokens.reset(s, newMatch)
    const impact = s.phase === 'moving' ? started + s.event.impactMs / 1000 / pace : t
    cameraRig.begin(s, t, impact)
    if (s.phase === 'moving' && s.event.to === 56) {
      burstTime = impact
      burstPoint = coords(s.event.p, s.event.i, s.event.to)
    }
    if (s.phase === 'won') {
      sound('win')
    }
    if (s.phase === 'choose' && s.face === 6) sound('six')
    for (const [i, action] of cues(s)) {
      if (!s.pieces[i].length) continue
      players[i].react(action, impact)
      if (['victory', 'six'].includes(action)) sound('cheer')
      else if (['caught', 'miss', 'surprise'].includes(action))
        sound(action === 'surprise' ? 'gasp' : 'chuckle')
      else if (action === 'finish' || action === 'applaud') sound('cheer')
    }
  }
  const backdropPose = new T.Matrix4()
  let lastFrame = 0,
    lastBackdrop = -Infinity
  function frame() {
    requestAnimationFrame(frame)
    const now = performance.now()
    // The arena behind the lobby is a preview, so it can render at a lower rate.
    const preview = !appScreen.playing
    if (preview && now - lastFrame < 34) return
    lastFrame = now
    const t = time(),
      age = (t - started) * pace
    const throwing = state.phase === 'throw'
    const arriving = state.phase === 'moving' && state.event.to === 56 && t < burstTime
    if (
      !endgame &&
      state.phase === 'moving' &&
      state.event.to === 56 &&
      state.pieces[state.event.p].filter((v) => v === 56).length >= 3 &&
      t >= burstTime
    ) {
      endgame = true
      onTension?.(true)
    }
    illuminate(t, state.pieces, arriving ? state.event : null, endgame)
    tokens.tick(state, t, age, allowed, pinned ?? hover)
    drawBoardEvent(state, t)
    const focus = throwing && cameraRig.clutch ? focusTime(state.event, age) : null
    const pose = dice.draw(state, t, focus?.age ?? age, thin, camera)
    const shot = cameraRig.tick(state, t, pose.age, players, dice.die, pose.wind, thin, preview)
    updateTags(shot)
    if (refreshBackdrop || (now - lastBackdrop >= 85 && !camera.matrixWorld.equals(backdropPose))) {
      renderer.setRenderTarget(rt)
      const shadows = renderer.shadowMap.needsUpdate
      renderer.shadowMap.needsUpdate = false
      renderer.render(backdrop, camera)
      renderer.shadowMap.needsUpdate = shadows
      renderer.setRenderTarget(null)
      refreshBackdrop = false
      lastBackdrop = now
      backdropPose.copy(camera.matrixWorld)
    }
    const watch =
      state.phase === 'moving'
        ? pieces[state.turn][state.event.i].piece.getWorldPosition(watchPosition)
        : pose.watch
    players.forEach((actor, i) => {
      const active = i === state.turn
      const wind = active ? pose.wind : 0
      const danger = risk[i] < 0 ? null : pieces[i][risk[i]].root.position
      actor.update(t, {
        active,
        wind,
        release: pose.release,
        backswing: active ? pose.backswing : 0,
        watch,
        danger,
        neighbors: players,
        thin,
      })
      if (bubbles[i].textContent) {
        const [x, y] = project(actor.anchor.getWorldPosition(new T.Vector3()))
        const padding = Math.min(33, width * 0.078)
        let preferred = x
        if (!thin && i === 2 && y - padding < nav.bottom + 14)
          preferred = Math.min(x, nav.left - padding - 7)
        if (!thin && i === 1 && y - padding < logo.bottom + 14)
          preferred = Math.max(x, logo.right + padding + 7)
        const dx =
          Math.max(padding, Math.min(width - padding, preferred)) - parseFloat(tags[i].style.left)
        bubbles[i].style.left = 'calc(50% + ' + dx + 'px)'
        const dy = Math.max(padding + 2, y - 10 + 3 * Math.sin(t * 5)) - parseFloat(tags[i].style.top)
        bubbles[i].style.top = 'calc(50% + ' + dy + 'px)'
      }
    })

    const dt = t - burstTime
    bursts.forEach((m, i) => {
      const visible = dt >= 0 && dt < 1
      if (!m.visible && visible && i === 0) sound('bonus')
      m.visible = visible
      if (!visible) return
      const r = dt * (2 + (i % 5) * 0.776)
      m.position.set(
        burstPoint[0] + Math.sin(i * 2.4) * r,
        0.57 + dt * (6 + (i % 6)) - 10 * dt * dt,
        burstPoint[1] + Math.cos(i * 2.4) * r,
      )
      m.scale.setScalar(0.123 * (1 - dt))
    })
    motes(t)
    if (t - shadowTime > 1 / 14) {
      renderer.shadowMap.needsUpdate = true
      shadowTime = t
    }
    if (pose.wind > 0 || throwing || state.phase === 'moving' || age < 0.55 || (dt >= 0 && dt < 1.42))
      renderer.shadowMap.needsUpdate = true
    renderFocus(scene, dice.die, shot === 'follow' ? (focus?.blur ?? 0) : 0)
  }
  frame()
  function pick(event) {
    const { clientX: x, clientY: y } = event
    let nearest = Infinity,
      id = null
    for (const i of allowed) {
      const r = pieces[state.turn][i].piece
      const [cx, cy] = project(r.localToWorld(new T.Vector3(0, 0.776, 0)))
      const distance = Math.hypot(cx - x, cy - y)
      if (distance < nearest && distance < Math.max(16, Math.min(width, height) * 0.043)) {
        nearest = distance
        id = i
      }
    }
    return id
  }
  function pin(i) {
    pinned = i
    tokens.preview(state, pinned ?? hover)
    onPreview?.(i)
  }
  let pointerType = 'mouse', pressState
  canvas.addEventListener('pointerdown', (e) => {
    pointerType = e.pointerType
    pressState = allowed.length ? state : null
  })
  canvas.onpointermove = (e) => {
    if (e.pointerType === 'touch') return
    hover = pick(e)
    tokens.preview(state, pinned ?? hover)
    canvas.style.cursor = hover !== null ? 'pointer' : state.phase === 'roll' && onDie(e) ? 'grab' : ''
  }
  canvas.onpointerleave = () => {
    hover = null
    tokens.preview(state, pinned)
  }
  canvas.onclick = (e) => {
    if (e.detail && (pressState !== state || document.elementFromPoint(e.clientX, e.clientY) !== canvas)) return
    const i = pick(e)
    if (!allowed.length) return
    if (i === null) {
      hover = null
      pin(null)
      return
    }
    if ((e.pointerType || pointerType) !== 'mouse' && pinned !== i) pin(i)
    else onPick(i)
  }
  function onDie(event) {
    const [x, y] = project(dice.die.position)
    return (
      dice.die.visible &&
      Math.hypot(x - event.clientX, y - event.clientY) < Math.max(23, Math.min(width, height) * 0.052)
    )
  }
  return {
    setState,
    reactToBoardEvent(event) {
      const t = time()
      state.pieces.forEach((row, p) => {
        const nearby = row.some(step => {
          if (step < 0 || step > 50) return false
          const gap = Math.abs(event.tile - index(p, step))
          return Math.min(gap, 52 - gap) <= 3
        })
        if (p === event.p || nearby) players[p].react(event.type === 'STORM_HAZARD' ? 'surprise' : p === event.p ? 'six' : 'applaud', t)
      })
    },
    cancelOrbit() {
      pressState = null
      cameraRig.cancelGesture()
    },
    selectMove(i) {
      if (allowed.includes(i)) pin(i)
    },
    setControls(canMove) {
      const next = canMove && state.phase === 'choose' ? legal(state) : []
      if (next.length === allowed.length && next.every((index, i) => index === allowed[i])) return
      allowed = next
      hover = null
      pin(null)
    },
    appearance(i,look){players[i]?.appearance?.(look)},
    cosmetics(look){illuminate.setPalette(look.board)},
    dieSkin(id){dice.setSkin(id)},
    onDie,
    get selection() {
      return pinned
    },
    clearSelection() {
      hover = null
      pin(null)
    },
    cycleMove(dir) {
      if (!allowed.length) return
      const current = allowed.indexOf(pinned ?? hover)
      const next =
        current < 0
          ? dir > 0
            ? 0
            : allowed.length - 1
          : (current + dir + allowed.length) % allowed.length
      pin(allowed[next])
    },
    aim(input) {
      dice.setAim(input, time())
    },
    get theme() {
      return rooms.index
    },
    switchTheme(id, persist = true) {
      if (!themes[id]) return
      const changed = rooms.index !== id
      rooms.select(id, persist)
      if (changed) applyRoom()
    },
    get quality() { return quality },
    setQuality(value) {
      if (!Object.hasOwn(qualities, value)) return
      quality = value
      localStorage.graphicsQuality = value
      layout()
    },
    setCameraMode: (mode) => cameraRig.setMode(mode),
    get mode() {
      return cameraRig.mode
    },
    toggle() {
      return cameraRig.cycle()
    },
    react(i, id) {
      const cue=emotes[id]??(id===6?['Confetti','🎉','victory']:null)
      if(cue)players[i]?.react(cue[2], time())
    },
  }
}
