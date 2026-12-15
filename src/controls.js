import { sanitize } from './dice.js'

// Distance sets power, horizontal displacement steers, a flick at release spins.
export function gesture(dx, dy, speed, span, ms, side) {
  return sanitize({
    power: 0.12 + (0.73 * Math.hypot(dx, dy)) / span + 0.15 * Math.min(1, ms / 1000),
    angle: (-side * dx) / (span * 0.68),
    spin: speed / 1120 + (0.34 * dx) / span,
  })
}

export function installThrow({ button, canvas, scene, canRoll, submit, player, feedback }) {
  let drag = null,
    timeout
  const now = () => performance.now()
  function update(e) {
    if (!drag || e.pointerId !== drag.id) return
    const t = now()
    if (e.clientX !== drag.x || e.clientY !== drag.y) {
      const dt = Math.max(8, t - drag.last)
      drag.speed = ((e.clientX - drag.x) * 1000) / dt
      drag.last = t
      drag.x = e.clientX
      drag.y = e.clientY
    }
  }
  function preview() {
    if (!drag) return
    if (!canRoll()) {
      cancel()
      return
    }
    const t = now(),
      dx = drag.x - drag.startX,
      dy = drag.y - drag.startY
    if (t - drag.start >= 165 || Math.hypot(dx, dy) > 7) {
      const span = Math.min(226, innerWidth * 0.36, innerHeight * 0.32)
      const velocity = drag.speed * Math.max(0, 1 - Math.max(0, t - drag.last - 50) / 160)
      drag.input = gesture(dx, dy, velocity, span, t - drag.start, [0, 3].includes(player()) ? 1 : -1)
      scene.aim(drag.input)
      feedback(drag.input)
    }
  }
  function animate() {
    preview()
    if (drag) timeout = requestAnimationFrame(animate)
  }
  function down(e) {
    if (drag || !canRoll() || !e.isPrimary || e.button !== 0) return
    if (e.currentTarget === canvas && !scene.onDie(e)) return
    e.preventDefault()
    const t = now()
    drag = {
      id: e.pointerId,
      target: e.currentTarget,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      speed: 0,
      last: t,
      start: t,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    animate()
  }
  function up(e) {
    if (drag?.id !== e.pointerId) return
    const hit = document.elementFromPoint(e.clientX, e.clientY)
    if (hit !== canvas && !button.contains(hit)) {
      cancel()
      return
    }
    update(e)
    preview()
    if (!drag) return
    const { input } = drag
    drag = null
    cancelAnimationFrame(timeout)
    feedback(null)
    submit(input)
  }
  function cancel() {
    if (!drag) return
    const { target, id } = drag
    drag = null
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id)
    cancelAnimationFrame(timeout)
    scene.aim(null)
    feedback(null)
  }
  for (const el of [button, canvas]) {
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', update)
    el.addEventListener('pointerup', up)
    for (const name of ['pointercancel', 'lostpointercapture'])
      el.addEventListener(name, (event) => {
        if (event.pointerId === drag?.id) cancel()
      })
    el.addEventListener('contextmenu', (e) => {
      if (drag) e.preventDefault()
    })
  }
  addEventListener('blur', cancel)
  document.addEventListener('visibilitychange', cancel)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel()
  })
  return cancel
}
