import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'

const migrations = ['0001_counts.sql']

export function migrate(db: DatabaseSync) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const version = Number(db.prepare('PRAGMA user_version').get()?.user_version)
    if (!Number.isInteger(version) || version < 0 || version > migrations.length)
      throw new Error('Unsupported SQLite schema version ' + version)
    for (const file of migrations.slice(version)) {
      db.exec(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8'))
    }
    // Existing unversioned installations must support the same counter key.
    db.prepare(`INSERT INTO counts (project, day, event, attributes, total) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project, day, event, attributes) DO UPDATE SET total = excluded.total`)
    if (version !== migrations.length) db.exec('PRAGMA user_version = ' + migrations.length)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
