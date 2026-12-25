import { maxRows } from '../validate.ts'
export { maxRows }

export const increment = `
  INSERT INTO counts (project, event, day, attributes, total)
  SELECT ?, ?, ?, value, 1 FROM json_each(?) WHERE true
  ON CONFLICT (project, day, event, attributes) DO UPDATE SET total = total + 1`

export type Counter = { project: string; event: string; day: string; attributes: string; total: number }

// One scheduled read. Refuse an oversized snapshot instead of silently publishing partial results.
export const snapshotQuery = `SELECT project, day, event, attributes, total FROM counts
  ORDER BY project, day, event, attributes LIMIT ${maxRows + 1}`

// Public request handlers have no database read capability.
export interface Store {
  add(project: string, event: string, day: string, groups: string): void | Promise<void>
  snapshot(): string | null | Promise<string | null>
}
