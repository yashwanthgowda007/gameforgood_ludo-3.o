import { expect, test } from '@playwright/test'

test.use({
  viewport: { width: 800, height: 500 },
  serviceWorkers: 'block',
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: process.env.LUDO_TEST_HARDWARE_GPU === '1'
      ? ['--enable-gpu', '--use-angle=d3d11']
      : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
})

test('room skins persist and keep every rendered camera position inside the room', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = []
  const hardware = process.env.LUDO_TEST_HARDWARE_GPU === '1'
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(quality => {
    localStorage.graphicsQuality = quality
    localStorage.music = 'off'
    const monitor = { frames: 0, outOfBounds: [], timings: [], roomDrawCalls: 0, scenes: {}, room: '', memory: {} }
    window.roomMonitor = monitor
    const scenes = new Map()
    const inside = ({ x, y, z }) => Math.abs(x) < 28 && Math.abs(z) < 28 && y > -2.63 && y < 43
    let lastFrame
    const observer = new EventTarget()
    window.__THREE_DEVTOOLS__ = observer
    observer.addEventListener('observe', ({ detail: renderer }) => {
      if (!renderer.isWebGLRenderer) return
      const render = renderer.render
      renderer.render = function (world, camera) {
        const { x, y, z } = camera.position
        if (camera.isPerspectiveCamera &&
            (Math.max(Math.abs(x), Math.abs(z)) > 26.751 || y < -1.381 || y > 41.751))
          monitor.outOfBounds.push([x, y, z])
        if (camera.isPerspectiveCamera) {
          const near = camera.position.clone()
          for (const u of [-1, 1]) for (const v of [-1, 1]) {
            near.set(u, v, -1).unproject(camera)
            if (!inside(near)) monitor.outOfBounds.push(near.toArray())
          }
        }
        const result = render.call(this, world, camera)
        if (camera.isPerspectiveCamera && world.name) {
          monitor.roomDrawCalls = Math.max(monitor.roomDrawCalls, renderer.info.render.calls)
          const instances = scenes.get(world.name) ?? new Set()
          instances.add(world)
          scenes.set(world.name, instances)
          monitor.scenes[world.name] = instances.size
          monitor.room = world.name
          monitor.memory = { ...renderer.info.memory }
        }
        if (camera.isPerspectiveCamera && !renderer.getRenderTarget() && world.background?.isTexture) {
          monitor.frames++
          const now = performance.now()
          if (lastFrame !== undefined && monitor.timings.length < 240) monitor.timings.push(now - lastFrame)
          lastFrame = now
        }
        return result
      }
    })
  }, hardware ? 'balanced' : 'low')
  const names = ['Classic Game Room', 'Royal Heritage Lounge', 'Neon Gaming Studio', 'Cozy Café Room']
  const click = selector => page.locator(selector).evaluate(element => element.click())
  await page.goto(process.env.LUDO_TEST_URL ?? 'http://localhost:5173')
  await click('#guest-entry')
  await click('[data-action="customize"]')
  const customize = page.locator('select[name=arena]')
  expect(await customize.locator('option').allTextContents()).toEqual(names)
  await expect(customize).toHaveValue('0')
  await customize.selectOption('1')
  await page.locator('#lobbyProfileForm button[type=submit]').click()
  await click('[data-action="pass"]')
  const setup = page.locator('select[name=roomSkin]')
  expect(await setup.locator('option').allTextContents()).toEqual(names)
  await expect(setup).toHaveValue('1')
  await setup.selectOption('2')
  await page.locator('[name=size]').selectOption('4')
  await expect(setup).toHaveValue('2')
  await click('#lobbyMatchForm button[type=submit]')
  await click('#settings')
  await expect(page.locator('#arena')).toHaveValue('2')
  await page.locator('#arena').selectOption('3')
  expect(await page.evaluate(() => localStorage.arena)).toBe('Cozy Café Room')
  await click('#roll')
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.ludoSave).state.lastDie),
    { timeout: 20_000 }).toBeTruthy()
  await click('#camera')
  await click('#camera')
  const board = page.locator('#scene')
  const bounds = await board.boundingBox()
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
  await page.mouse.move(center.x, center.y)
  await page.mouse.down()
  await page.mouse.move(center.x + 240, center.y - 125, { steps: 8 })
  await page.mouse.up()
  for (let i = 0; i < 8; i++) await page.mouse.wheel(150, 150)
  async function sample() {
    await page.evaluate(() => {
      window.roomMonitor.timings = []
      window.roomMonitor.roomDrawCalls = 0
    })
    await expect.poll(() => page.evaluate(() => window.roomMonitor.timings.length), { timeout: 20_000 }).toBeGreaterThan(15)
    const data = await page.evaluate(() => window.roomMonitor)
    const times = data.timings.slice(1)
    return { calls: data.roomDrawCalls, fps: 1000 * times.length / times.reduce((sum, n) => sum + n, 0) }
  }
  const measurement = await sample()
  const monitor = await page.evaluate(() => window.roomMonitor)
  expect(monitor.outOfBounds).toEqual([])
  expect(measurement.fps).toBeGreaterThan(0)
  // The cached backdrop can skip draws once the camera stops moving.
  expect(monitor.roomDrawCalls).toBeLessThan(100)
  expect(errors).toEqual([])
  const adapter = await page.evaluate(() => {
    const gl = document.querySelector('#scene').getContext('webgl2')
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    return debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
  })
  console.log('Free Orbit frames/s:', measurement.fps.toFixed(1), 'Adapter:', adapter)
  if (hardware) {
    await click('#camera') // Return to cinematic, currently at the table.
    for (const [id, name] of names.entries()) {
      await click('#settings')
      await page.locator('#arena').selectOption(String(id))
      if (await page.locator('dialog').evaluate(dialog => dialog.open)) await click('#close')
      const { fps } = await sample()
      console.log(name + ':', fps.toFixed(1), 'frames/s')
    }
    const lap = async () => {
      for (const [id, name] of names.entries()) {
        await click('#settings')
        await page.locator('#arena').selectOption(String(id))
        await expect.poll(() => page.evaluate(() => window.roomMonitor.room), { timeout: 15_000 }).toBe(name)
      }
    }
    await lap()
    const warmed = await page.evaluate(() => window.roomMonitor.memory)
    const cdp = await page.context().newCDPSession(page)
    async function retainedHeap() {
      await cdp.send('HeapProfiler.collectGarbage')
      return (await cdp.send('Runtime.getHeapUsage')).usedSize
    }
    const initialHeap = await retainedHeap()
    for (let i = 0; i < 4; i++) await lap()
    const finalHeap = await retainedHeap()
    await cdp.detach()
    const final = await page.evaluate(() => window.roomMonitor)
    expect(final.scenes).toEqual(Object.fromEntries(names.map(name => [name, 1])))
    expect(final.memory).toEqual(warmed)
    expect(final.outOfBounds).toEqual([])
    expect(finalHeap - initialHeap).toBeLessThan(1_000_000)
    console.log('After 16 more switches:', final.memory,
      'Retained heap change:', finalHeap - initialHeap, 'bytes')
  }
})
