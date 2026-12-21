// Node's real SQLite backend with the subset of the D1 interface used by the Worker.
import { DatabaseSync } from 'node:sqlite'
import { readFile } from 'node:fs/promises'
export async function database() {
  const sql = new DatabaseSync(':memory:')
  sql.exec(await readFile(new URL('../drizzle/0000_matches.sql', import.meta.url), 'utf8'))
  return {
    prepare(query) {
      const stmt = sql.prepare(query)
      return {
        bind(...args) {
          return {
            first: () => stmt.get(...args),
            all: () => ({ results: stmt.all(...args) }),
            run: () => ({ meta: stmt.run(...args) }),
            execute: () =>
              /^SELECT/.test(query) ? { results: stmt.all(...args) } : { meta: stmt.run(...args) },
          }
        },
      }
    },
    batch(ops) {
      sql.exec('BEGIN')
      try {
        let out = ops.map((o) => o.execute())
        sql.exec('COMMIT')
        return out
      } catch (e) {
        sql.exec('ROLLBACK')
        throw e
      }
    },
  }
}
