import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const season = () => new Date().toISOString().slice(0, 7)
export const profileId = (key) =>
  typeof key === 'string' && /^[a-f0-9]{48}$/.test(key)
    ? createHash('sha256').update(key).digest('hex')
    : null
function ranked(row) {
  const tier =
    row.rating >= 1300
      ? 'Diamond'
      : row.rating >= 1150
        ? 'Gold'
        : row.rating >= 1000
          ? 'Silver'
          : 'Bronze'
  return { ...row, tier }
}
export function rankings(path = process.env.LUDO_DB || join(homedir(), '.ludo3-ratings.sqlite')) {
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE IF NOT EXISTS scores (
    season TEXT, id TEXT, name TEXT, rating INTEGER, wins INTEGER, games INTEGER, streak INTEGER,
    PRIMARY KEY(season,id))`)
  const get = db.prepare('SELECT name,rating,wins,games,streak FROM scores WHERE season=? AND id=?')
  const leaders = db.prepare(
    'SELECT name,rating,wins,games,streak FROM scores WHERE season=? ORDER BY rating DESC,wins DESC,name LIMIT 25',
  )
  const set = db.prepare('INSERT OR REPLACE INTO scores VALUES(?,?,?,?,?,?,?)')
  function stats(id, month = season()) {
    return ranked(get.get(month, id) ?? { rating: 1000, games: 0, wins: 0, streak: 0 })
  }
  function finish(players, winner, month) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const a = stats(players[0].profile, month),
        b = stats(players[2].profile, month)
      const change = Math.round(
        32 * ((winner === 0 ? 1 : 0) - 1 / (1 + 10 ** ((b.rating - a.rating) / 400))),
      )
      for (const p of [0, 2]) {
        const old = p === 0 ? a : b
        set.run(
          month,
          players[p].profile,
          players[p].name,
          old.rating + (p === 0 ? change : -change),
          old.wins + Number(p === winner),
          old.games + 1,
          p === winner ? old.streak + 1 : 0,
        )
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return {
    stats,
    finish,
    board: (id, month) => ({ month, me: stats(id, month), leaders: leaders.all(month).map(ranked) }),
  }
}
