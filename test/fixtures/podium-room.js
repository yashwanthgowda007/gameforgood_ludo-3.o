import { mock } from 'node:test'
import * as rules from '../../src/rules.js'

// Start the first match one hop from a Classic podium. All subsequent moves,
// socket messages, turn deadlines and rematches go through the real server.
let seeded = false
function fresh(settings) {
  const s = rules.fresh(settings)
  if (!seeded && settings.format === 'classic') {
    seeded = true
    s.pieces = [[56, 56, 56, 55], [56, 56, 56, 56], [12, -1, -1, -1], [56, 56, 56, 56]]
    s.finishOrder = [1, 3]
    s.phase = 'choose'
    s.face = 1
    s.seq = 120
  }
  return s
}
mock.module('../../src/rules.js', { namedExports: { ...rules, fresh } })
await import('../../server.js')
