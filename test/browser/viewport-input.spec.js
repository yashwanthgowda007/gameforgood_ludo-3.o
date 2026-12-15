import { expect, test } from '@playwright/test'

const hardware = process.env.LUDO_TEST_HARDWARE_GPU === '1'
test.use({
  serviceWorkers: 'block',
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: hardware ? ['--enable-gpu', '--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
})

for (const mobile of [false, true]) {
  test.describe(mobile ? 'Mobile touch' : 'Desktop mouse', () => {
    test.use({ viewport: mobile ? { width: 375, height: 667 } : { width: 1280, height: 720 }, hasTouch: mobile, isMobile: mobile })

    test('the commentary stays above the viewport while a real pawn click moves the token', async ({ page }) => {
      test.setTimeout(90_000)
      await page.addInitScript(() => {
        localStorage.cameraMode = 'Tactical Locked'
        localStorage.graphicsQuality = 'low'
        localStorage.music = 'off'
        localStorage.smartMove = 'off'
        const random = crypto.getRandomValues.bind(crypto)
        crypto.getRandomValues = array => {
          if (window.nextFace && array instanceof Uint32Array && array.length === 1) {
            array[0] = window.nextFace - 1
            window.nextFace = 0
            return array
          }
          return random(array)
        }
        const tools = window.__THREE_DEVTOOLS__ = new EventTarget()
        let world, lens
        tools.addEventListener('observe', ({ detail: renderer }) => {
          if (!renderer.isWebGLRenderer) return
          const render = renderer.render
          renderer.render = function (scene, camera) {
            if (camera.isPerspectiveCamera && scene.background?.isTexture) {
              world = scene
              lens = camera
            }
            return render.call(this, scene, camera)
          }
        })
        window.movablePawn = () => {
          const root = world?.children.find(node => node.children.some(mesh =>
            mesh.geometry?.type === 'TorusGeometry' && mesh.visible &&
            mesh.material?.color?.getHex() === 0xfff085))
          const pawn = root?.children.find(node => node.isGroup)
          if (!pawn) return null
          const pos = pawn.position.clone().set(0, .776, 0)
          pawn.localToWorld(pos).project(lens)
          const bounds = document.querySelector('#scene').getBoundingClientRect()
          return [bounds.left + (pos.x + 1) * bounds.width / 2, bounds.top + (1 - pos.y) * bounds.height / 2]
        }
      })
      await page.route('**/api/ludo-director*', route => route.fulfill({ json: {
        event_type: 'BOUNTY_RING', target_player: 'Red', target_tile_index: 19, duration_turns: 2,
        headline: 'Claim the Bounty Ring', commentary: 'Red leads from tile 19.',
        ai_reasoning: 'The leading pawn is in play.', intel_device: 'CPU', inference_ms: 110,
      } }))
      const click = selector => page.locator(selector).evaluate(element => element.click())
      await page.goto(process.env.LUDO_TEST_URL ?? 'http://localhost:5173')
      await click('#guest-entry')
      await click('[data-action="pass"]')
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
      await page.keyboard.press('ArrowRight')
      await click('#roll')
      const banner = page.locator('#game-master-event')
      await expect(banner).toBeVisible({ timeout: 20_000 })
      const canvas = await page.locator('#scene').boundingBox()
      const box = await banner.boundingBox()
      expect(box.y + box.height).toBeLessThanOrEqual(canvas.y)
      expect(await banner.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none')
      await click('#director-log')
      await expect(banner.locator('details')).toHaveAttribute('open', '')
      await page.evaluate(() => {
        window.nextFace = 1
        document.querySelector('#roll').click()
      })
      await page.waitForFunction(() => JSON.parse(localStorage.ludoSave).state.phase === 'choose' &&
        window.movablePawn(), null, { timeout: 20_000 })
      const point = await page.evaluate(() => window.movablePawn())
      expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, point)).toBe('scene')
      if (mobile) {
        await page.touchscreen.tap(...point)
        await expect(page.locator('#prompt')).toContainText('Move piece')
        await page.touchscreen.tap(...point)
      } else await page.mouse.click(...point)
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.ludoSave).state.pieces[0][0])).toBe(20)
      await expect(banner).toBeVisible()
      expect(await page.locator('#scene').boundingBox()).toEqual(canvas)
    })
  })
}
