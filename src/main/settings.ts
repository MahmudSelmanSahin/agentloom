import { eq } from 'drizzle-orm'
import type { Db } from './db/client'
import { settings } from './db/schema'

/** JSON values stored by key in the `settings` table. */
export class SettingsStore {
  constructor(private readonly db: Db) {}

  async get<T>(key: string): Promise<T | undefined> {
    const row = await this.db.select().from(settings).where(eq(settings.key, key)).get()
    return row ? (JSON.parse(row.value) as T) : undefined
  }

  async set(key: string, value: unknown): Promise<void> {
    const json = JSON.stringify(value)
    await this.db
      .insert(settings)
      .values({ key, value: json })
      .onConflictDoUpdate({ target: settings.key, set: { value: json } })
  }

  async delete(key: string): Promise<void> {
    await this.db.delete(settings).where(eq(settings.key, key))
  }
}
