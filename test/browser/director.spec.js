import { expect, test } from '@playwright/test'

test.use({
  viewport: { width: 400, height: 320 },
  serviceWorkers: 'block',
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: process.env.LUDO_TEST_HARDWARE_GPU === '1'
      ? ['--enable-gpu', '--use-angle=d3d11']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
})

for (const scenario of ['OpenVINO', 'Unavailable', 'Timeout']) {
test(`${scenario} telemetry and event banner recover on restart`, async ({ page }) => {
  const live = process.env.LUDO_TEST_LIVE_DIRECTOR === '1'
  const offline = process.env.LUDO_TEST_DIRECTOR_OFFLINE === '1'
  test.skip((live && scenario !== 'OpenVINO') || (offline && scenario !== 'Unavailable'),
    'External service checks run their matching scenario')
  test.setTimeout(120_000)
  await page.addInitScript(() => { localStorage.graphicsQuality = 'low' })
  let capturedBoard
  await page.route('**/api/ludo-director*', async route => {
    capturedBoard = route.request().postDataJSON()
    if (live || offline) return route.continue()
    if (scenario === 'Unavailable') return route.fulfill({ status: 503, json: {} })
    if (scenario === 'Timeout') await new Promise(resolve => setTimeout(resolve, 3500))
    await route.fulfill({ headers: { 'X-Ludo-Device-Label': 'iGPU' }, json: {
      event_type: 'BOUNTY_RING', target_player: 'Red', target_tile_index: 19, duration_turns: 2,
      headline: 'Claim the Bounty Ring', commentary: 'Red leads from tile 19.',
      ai_reasoning: 'The front pawn is on the shared track.', intel_device: 'GPU', inference_ms: 146,
    } }).catch(() => {})
  })
  const click = selector => page.locator(selector).evaluate(button => button.click())
  await page.goto(process.env.LUDO_TEST_URL ?? 'http://localhost:5173')
  await click('#guest-entry')
  await click('[data-action="pass"]')
  await expect(page.locator('[name=director]')).toHaveValue('on')
  await click('#lobbyMatchForm button[type=submit]')
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.ludoSave)
    Object.assign(saved.state, {
      phase: 'choose', seq: 2, face: 1,
      pieces: [[18, -1, -1, -1], [6, 3, -1, -1], [], []],
    })
    localStorage.ludoSave = JSON.stringify(saved)
  })
  await page.reload()
  await page.locator('[data-action="resume"]').waitFor()
  await click('[data-action="resume"]')
  const viewport = await page.locator('#scene').boundingBox()
  await page.keyboard.press('ArrowRight')
  await click('#roll')
  await expect.poll(() => capturedBoard?.recent_captures[0]?.tile_index, { timeout: 20_000 }).toBe(19)
  await expect(page.locator('#roll')).toBeEnabled()
  const pill = page.locator('#director-telemetry')
  const banner = page.locator('#game-master-event')
  if (live) await expect(pill).toContainText(/Local Fallback|(?:CPU|GPU|iGPU|NPU) · \d+ ms/)
  else if (scenario === 'OpenVINO') {
    await expect(pill).toContainText('iGPU · 146 ms')
    await expect(banner).toContainText('Red leads from tile 19.')
    await expect(banner.locator('summary')).toHaveText('Why AI?')
  } else {
    await expect(pill).toContainText('Local Fallback')
    await expect(pill).toContainText('Start OpenVINO server for Intel NPU/GPU/CPU')
    await expect(banner.locator('summary')).toHaveText('Why?')
  }
  await expect(banner).toBeVisible()
  expect(await banner.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none')
  expect((await banner.boundingBox()).width).toBeLessThanOrEqual(Math.min(460, 400 * 0.92))
  expect((await banner.boundingBox()).y + (await banner.boundingBox()).height).toBeLessThanOrEqual(viewport.y)
  if (live || offline) console.log(await pill.innerText(), await banner.locator('strong').innerText())
  await click('#game-master-event summary')
  await expect(banner.locator('details p')).toBeVisible()
  expect(await page.locator('#scene').boundingBox()).toEqual(viewport)
  expect((await banner.boundingBox()).y + (await banner.boundingBox()).height).toBeLessThanOrEqual(viewport.y)
  await expect(banner).toBeHidden({ timeout: 8000 })
  expect(await page.evaluate(() => JSON.parse(localStorage.ludoSave).state.boardEvent)).toBeTruthy()
  await click('#director-log')
  await expect(banner.locator('details p')).toBeVisible()
  expect(await page.locator('#scene').boundingBox()).toEqual(viewport)
  await click('#director-dismiss')
  await expect(banner).toBeHidden()
  await click('#settings')
  await click('#director-telemetry-setting')
  await expect(pill).toBeHidden()
  await click('#close')
  await click('#home')
  await click('#menuRestart')
  await click('#menuYes')
  await expect(page.locator('#game-master-event')).toBeHidden()
  expect(await page.evaluate(() => JSON.parse(localStorage.ludoSave).state.boardEvent)).toBeUndefined()
})
}
