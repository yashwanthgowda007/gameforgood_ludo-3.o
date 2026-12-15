export function directorHud(root) {
  const banner = root.querySelector('#game-master-event')
  const title = banner.querySelector('strong')
  const commentary = banner.querySelector('p')
  const details = banner.querySelector('details')
  const reason = details.querySelector('p')
  const why = details.querySelector('summary')
  const log = root.querySelector('#director-log')
  const dismiss = root.querySelector('#director-dismiss')
  const pill = root.querySelector('#director-telemetry')
  const status = pill.querySelector('span')
  const guide = pill.querySelector('small')
  const hostedDemo = import.meta.env.MODE === 'pages'
  let timer, fadeTimer, ready = false, inLog = false
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

  function cancelDismissal() {
    clearTimeout(timer)
    clearTimeout(fadeTimer)
    banner.classList.remove('dismissing')
  }
  function hideBanner(restoreFocus = false) {
    const restore = restoreFocus && banner.contains(document.activeElement)
    cancelDismissal()
    banner.hidden = true
    details.open = false
    inLog = false
    log.setAttribute('aria-pressed', 'false')
    if (restore) log.focus({ preventScroll: true })
  }
  function fadeOut() {
    if (reducedMotion.matches) return hideBanner(true)
    banner.classList.add('dismissing')
    fadeTimer = setTimeout(() => hideBanner(true), 160)
  }
  log.addEventListener('click', () => {
    if (inLog) return hideBanner()
    cancelDismissal()
    inLog = true
    details.open = true
    banner.hidden = false
    log.setAttribute('aria-pressed', 'true')
  })
  dismiss.addEventListener('click', () => hideBanner(true))
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !banner.hidden) hideBanner(true)
  })
  function showTelemetry() {
    pill.hidden = !ready || localStorage.directorTelemetry === 'off'
  }
  return {
    reset() {
      ready = false
      root.hidden = true
      document.body.classList.remove('director-rail')
      showTelemetry()
      hideBanner()
      log.disabled = true
      status.textContent = hostedDemo ? 'Local Fallback' : 'Awaiting inference'
      guide.hidden = true
    },
    enable() {
      ready = true
      root.hidden = false
      document.body.classList.add('director-rail')
      showTelemetry()
    },
    showTelemetry,
    report(result) {
      status.textContent = result ? `${result.device} · ${result.latency} ms` : 'Local Fallback'
      guide.hidden = hostedDemo || Boolean(result)
    },
    announce(proposal, local) {
      hideBanner()
      title.textContent = proposal.headline.slice(0, 64)
      commentary.textContent = proposal.commentary.slice(0, 180)
      reason.textContent = proposal.ai_reasoning.slice(0, 180)
      title.title = title.textContent
      commentary.title = commentary.textContent
      reason.title = reason.textContent
      commentary.scrollLeft = reason.scrollLeft = 0
      why.textContent = local ? 'Why?' : 'Why AI?'
      why.title = local ? 'Why this event was chosen locally' : 'Why AI chose this'
      log.disabled = false
      banner.hidden = false
      timer = setTimeout(fadeOut, 4500)
    },
  }
}
