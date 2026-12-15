import { expect, test } from '@playwright/test'

test.use({
  viewport: { width: 560, height: 380 },
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: process.env.LUDO_TEST_HARDWARE_GPU === '1'
      ? ['--enable-gpu', '--use-angle=d3d11']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
})

test('fresh match through capture, four exact finishes, rematch and exit', async ({ page }) => {
  test.setTimeout(600_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  await page.addInitScript(() => {
    localStorage.graphicsQuality = 'low'
    localStorage.music = 'off'
    localStorage.silent = 'on'
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail }) => {
      if (detail.isScene) scenes.push(detail)
    })
    // Read the die from the live scene, including in a minified production build.
    let die
    window.readDie = () => {
      if (!die) for (const scene of scenes)
        scene.traverse(object => { if (object.userData.setSkin) die = object })
      if (!die?.visible) throw new Error('Expected a visible die')
      return [...die.position.toArray(), ...die.quaternion.toArray()]
    }
    // Supply just the next offline face. Trajectory seeds, collisions, turn
    // scheduling and victory all use the normal implementation.
    const random = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = array => {
      if (window.nextFace && array instanceof Uint32Array && array.length === 1) {
        array[0] = window.nextFace - 1
        window.nextFace = 0
        return array
      }
      return random(array)
    }
  })
  await page.clock.install()
  await page.goto(process.env.LUDO_TEST_URL ?? 'http://localhost:5173')
  const screen = () => page.locator('body').getAttribute('data-screen')
  const click = selector => page.locator(selector).evaluate(button => button.click())
  const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('ludoSave')))
  expect(await screen()).toBe('login')
  await click('#guest-entry')
  await expect(page.locator('body')).toHaveAttribute('data-screen', 'home')
  await click('[data-action="pass"]')
  expect(await screen()).toBe('setup')
  await page.locator('[name=director]').selectOption('off')
  await page.locator('[name=name0]').fill('Red')
  await page.locator('[name=name1]').fill('Green')
  await click('#lobbyMatchForm button[type=submit]')
  expect(await screen()).toBe('playing')
  const first = await save()
  expect(first.state.pieces).toEqual([[-1,-1,-1,-1], [-1,-1,-1,-1], [], []])

  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)))
  const opening = [6, 5, 6, 1, 6, 3]
  let rolls = 0, captures = 0, homes = 0, checks = 0
  const seatRolls = [0, 0]
  const checkDie = async (expected, label) => {
    const pose = await page.evaluate(() => window.readDie())
    // Saved JSON serializes both signed zeros as 0.
    expect(pose.every((v, i) => v === expected[i]), 'throw ' + rolls + ', ' + label).toBe(true)
    checks++
  }
  while (rolls < 100) {
    const { state } = await save()
    expect(state.phase).toBe('roll')
    const step = state.pieces[state.turn].find(value => value < 56)
    const face = opening[rolls] ?? (state.turn === 1 ? 2 : step < 0 ? 6 :
      Math.min(state.sixes >= 2 ? 5 : 6, 56 - step))
    await page.evaluate(value => {
      window.nextFace = value
      document.querySelector('#roll').click()
    }, face)
    rolls++
    seatRolls[state.turn]++
    const flight = (await save()).state
    expect([flight.phase, flight.face, flight.seq]).toEqual(['throw', face, state.seq + 1])
    const settled = flight.event.frames.at(-1)
    await page.clock.fastForward(flight.event.duration - 20)
    await page.clock.runFor(18)
    await checkDie(settled, 'final replay frame')
    await page.clock.fastForward(32)
    await page.clock.runFor(16)
    const landed = (await save()).state
    expect(landed.lastDie).toEqual(settled)
    await checkDie(settled, landed.phase)
    if (landed.phase === 'skip') {
      await page.clock.fastForward(landed.event.duration)
    } else {
      expect(landed.phase).toBe('choose')
      await page.keyboard.press('ArrowRight')
      await click('#roll')
      const move = (await save()).state
      expect(move.phase).toBe('moving')
      await page.clock.runFor(16)
      await checkDie(settled, 'pawn hop')
      captures += move.event.hits.length
      for (const [p,i] of move.event.hits) expect(move.pieces[p][i]).toBe(-1)
      if (move.event.to === 56) {
        expect(move.event.from + face).toBe(56)
        homes++
      }
      await page.clock.fastForward(move.event.duration)
    }
    await page.clock.runFor(16)
    await checkDie(settled, 'next turn or victory')
    await page.clock.fastForward(250)
    await page.clock.runFor(16)
    await checkDie(settled, 'idle after landing')
    if (await page.locator('#again').isVisible()) break
  }
  expect(homes).toBe(4)
  expect(captures).toBeGreaterThan(0)
  expect(await save()).toBeNull()
  await expect(page.locator('.results-table tbody tr').first()).toContainText('Red')
  await expect(page.locator('.results-table tbody tr').first()).toContainText('4/4')
  const stats = await page.locator('.results-table tbody tr').evaluateAll(rows =>
    rows.map(row => [...row.cells].slice(2).map(cell => cell.textContent.trim())))
  expect(stats).toEqual([['4/4', String(seatRolls[0]), String(captures)], ['0/4', String(seatRolls[1]), '0']])
  await click('#again')
  const rematch = await save()
  expect(rematch.matchId).not.toBe(first.matchId)
  expect(rematch.state.seq).toBe(0)
  expect(rematch.state.lastDie).toBeUndefined()
  expect(rematch.state.pieces).toEqual(first.state.pieces)
  expect(rematch.state.matchStats).toEqual(first.state.matchStats)
  await click('#roll')
  expect((await save()).state.phase).toBe('throw')
  await click('#home')
  await click('#menuExit')
  await click('#menuYes')
  expect(await screen()).toBe('home')
  const checkpoint = await save()
  await page.clock.fastForward(10_000)
  expect(await save()).toEqual(checkpoint)
  expect(errors).toEqual([])
  console.log(JSON.stringify({ rolls, captures, homes, settledPoseChecks: checks, stats }))
})
