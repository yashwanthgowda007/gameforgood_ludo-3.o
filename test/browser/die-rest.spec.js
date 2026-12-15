import { expect, test } from '@playwright/test'

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } })

// Run against the development server so the test can exercise the same
// presentation modules the game imports, with precise replay timestamps.
test('the upward pips and settled transform survive every turn transition', async ({ page }) => {
  const url = new URL('/__die_check', process.env.LUDO_TEST_URL ?? 'http://localhost:5173')
  await page.route(url.href, (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto(url.href)
  const results = await page.evaluate(async () => {
    const T = await import('/node_modules/three/build/three.module.js')
    const { throwView } = await import('/src/throw.js')
    const { roll, random, windup } = await import('/src/dice.js')
    const { fresh, advance } = await import('/src/rules.js')
    const camera = new T.PerspectiveCamera()
    const sounds = []
    const view = throwView(new T.Scene(), (sound) => sounds.push(sound))
    const rng = random(93)
    const die = view.die
    const transform = () => [...die.position.toArray(), ...die.quaternion.toArray()]
    function requirePose(frame, phase) {
      if (!die.visible || transform().some((v, i) => v !== frame[i]))
        throw new Error('Die moved or disappeared during ' + phase)
    }
    function countTopPips() {
      die.updateWorldMatrix(true, true)
      let count = 0
      die.traverse((mesh) => {
        if (mesh.geometry?.type !== 'SphereGeometry') return
        for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
          const matrix = new T.Matrix4()
          if (mesh.isInstancedMesh) mesh.getMatrixAt(i, matrix)
          matrix.premultiply(mesh.matrixWorld)
          if (matrix.elements[13] > die.position.y + 0.59) count++
        }
      })
      return count
    }
    const results = []
    let lastDie
    for (let face = 1; face <= 6; face++) {
      const board = { ...fresh(), turn: face % 4, seq: 10 * face, lastDie }
      const replay = roll(board.turn, {}, board.pieces, (limit) =>
        limit === 6 ? face - 1 : Math.floor(rng() * limit))
      const flight = advance(board, { type: 'roll' }, () => replay)
      view.begin(flight)
      view.draw(flight, 20, 0, false, camera)
      if (lastDie) requirePose(lastDie, 'pickup start')
      view.draw(flight, 21, windup, false, camera)
      view.draw(flight, 24, 4, false, camera)
      lastDie = replay.frames.at(-1)
      requirePose(lastDie, 'last frame')
      results.push(countTopPips())
      view.begin(flight)
      view.draw(flight, 25, 0.1, false, camera)
      requirePose(lastDie, 'duplicate throw with earlier timestamp')
      let state = advance(flight, { type: 'tick' })
      for (;;) {
        view.begin(state)
        view.draw(state, 26, 5, false, camera)
        requirePose(lastDie, state.phase)
        if (state.phase === 'roll') break
        state = advance(state, state.phase === 'choose' ? { type: 'move', i: 0 } : { type: 'tick' })
      }
      view.setAim({ power: 0.7, angle: 0.2, spin: 0 }, 27)
      view.draw(state, 27, 5, false, camera)
      requirePose(lastDie, 'start of hold')
      view.draw(state, 28, 6, false, camera)
      if (die.position.distanceTo(new T.Vector3(...lastDie.slice(0, 3))) < 0.1)
        throw new Error('Held die stayed on the board')
      view.setAim(null, 28)
      view.draw(state, 29, 7, false, camera)
      requirePose(lastDie, 'cancelled aim')
      const won = { ...state, phase: 'won' }
      view.begin(won)
      view.draw(won, 30, 8, false, camera)
      requirePose(lastDie, 'results')
    }
    return { faces: results, releases: sounds.filter((sound) => sound === 'release').length }
  })
  expect(results).toEqual({ faces: [1, 2, 3, 4, 5, 6], releases: 6 })
})
