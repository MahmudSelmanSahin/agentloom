import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy'
import * as schema from './schema'

export type Db = SqliteRemoteDatabase<typeof schema>

export interface Database {
  db: Db
  close(): void
}

/**
 * Opens the app database with Node's built-in SQLite (no native module to
 * rebuild for Electron) and exposes it to Drizzle through the proxy driver.
 */
export function openDatabase(path: string): Database {
  const sqlite = new DatabaseSync(path)
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  runMigrations(sqlite)

  const db = drizzle(
    async (sql, params, method) => {
      const stmt = sqlite.prepare(sql)
      const args = params as SQLInputValue[]
      if (method === 'run') {
        stmt.run(...args)
        return { rows: [] }
      }
      stmt.setReturnArrays(true)
      if (method === 'get') {
        const row = stmt.get(...args)
        return { rows: (row ?? undefined) as unknown as unknown[] }
      }
      return { rows: stmt.all(...args) as unknown as unknown[] }
    },
    { schema }
  )

  return { db, close: () => sqlite.close() }
}

// SQL files written by drizzle-kit, bundled into the main process at build time.
const migrationFiles = import.meta.glob<string>('./migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true
})

export function runMigrations(sqlite: DatabaseSync): void {
  sqlite.exec(
    'CREATE TABLE IF NOT EXISTS __migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)'
  )
  const applied = new Set(
    (sqlite.prepare('SELECT name FROM __migrations').all() as { name: string }[]).map((r) => r.name)
  )
  const pending = Object.entries(migrationFiles)
    .map(([file, sql]) => ({
      name: file
        .split('/')
        .pop()!
        .replace(/\.sql$/, ''),
      sql
    }))
    .filter((m) => !applied.has(m.name))
    .sort((a, b) => a.name.localeCompare(b.name))

  for (const migration of pending) {
    sqlite.exec('BEGIN')
    try {
      for (const statement of migration.sql.split('--> statement-breakpoint')) {
        if (statement.trim()) sqlite.exec(statement)
      }
      sqlite
        .prepare('INSERT INTO __migrations (name, applied_at) VALUES (?, ?)')
        .run(migration.name, Date.now())
      sqlite.exec('COMMIT')
    } catch (error) {
      sqlite.exec('ROLLBACK')
      throw error
    }
  }
}
