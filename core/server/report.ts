import { validAttributes, type Registry } from '../index.ts'
import { boundaries, matchingGroup } from './aggregation.ts'
import { maxRows, type Counter } from './store.ts'

export const snapshotKey = 'counts-v1'

function interval(key: string, before: string) {
  if (key === 'older') return { before: before + '-01' }
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) return { month: key }
  if (/^\d{4}-\d{2}-\d{2}$/.test(key) && new Date(key).toISOString().slice(0, 10) === key) {
    return { day: key }
  }
  throw new Error('Invalid counter interval')
}

function publicCounter(registry: Registry, row: Counter, now: Date) {
  const { project, event, day, total } = row
  const schema = registry.definition(project, event)
  const attributes = JSON.parse(row.attributes)
  if (
    !schema ||
    !attributes ||
    typeof attributes !== 'object' ||
    Array.isArray(attributes) ||
    JSON.stringify(attributes) !== row.attributes ||
    !validAttributes(schema, attributes, true) ||
    !Number.isSafeInteger(total) ||
    total < 1
  ) {
    throw new Error('Stored counter does not match the public registry')
  }
  const group = matchingGroup(schema, Object.keys(attributes), true)
  if (group < 0) throw new Error('Undeclared attribute combination')
  const { monthly } = boundaries(now, registry.catalog.retention[project])
  return { group, counter: { project, event, ...interval(day, monthly), attributes, total } }
}

export function buildSnapshot(registry: Registry, rows: Counter[], now = new Date()) {
  if (rows.length > maxRows) throw new Error('Snapshot exceeds configured row limit')
  return JSON.stringify({
    registry: registry.snapshotId,
    asOf: now.toISOString(),
    counts: rows.map((row) => publicCounter(registry, row, now))
  })
}

type Snapshot = { registry: string; asOf: string; counts: ReturnType<typeof publicCounter>[] }

export function reportFromSnapshot(
  registry: Registry,
  raw: string,
  project?: string,
  event?: string,
  filters: Record<string, string> = {}
) {
  const snapshot: Snapshot = JSON.parse(raw)
  if (snapshot.registry !== registry.snapshotId)
    throw new Error('Snapshot requires refresh after registry change')
  const entries = Object.entries(filters)
  const schema = project && event ? registry.definition(project, event) : undefined
  const selected = schema ? matchingGroup(schema, Object.keys(filters)) : 0
  const counts = []
  const breakdowns = []
  let total = 0
  for (const { group, counter } of snapshot.counts) {
    if ((project && counter.project !== project) || (event && counter.event !== event)) continue
    if (group !== selected) {
      if (!entries.length) breakdowns.push(counter)
      continue
    }
    if (!entries.every(([key, value]) => counter.attributes[key] === value)) continue
    counts.push(counter)
    total += counter.total
  }
  return { asOf: snapshot.asOf, counts, total, ...(breakdowns.length ? { breakdowns } : {}) }
}
