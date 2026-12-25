import type { Registry, Definition, Retention } from '../index.ts'

export function groups(schema: Definition, values: Record<string, string>) {
  return schema.groupBy.map((keys) => Object.fromEntries([...keys].sort().map((key) => [key, values[key]])))
}

export function matchingGroup(schema: Definition, keys: string[], exact = false) {
  return schema.groupBy.findIndex(
    (group) => (!exact || group.length === keys.length) && keys.every((key) => group.includes(key))
  )
}

export function boundaries(now: Date, policy: Retention) {
  const month = (offset: number) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1)).toISOString().slice(0, 7)
  const daily = month(policy.dailyMonths - 1)
  const monthly = month(policy.dailyMonths + policy.monthlyMonths - 1)
  return { daily, monthly }
}

export function bucket(now: Date, policy: Retention) {
  if (policy.dailyMonths) return now.toISOString().slice(0, 10)
  if (policy.monthlyMonths) return now.toISOString().slice(0, 7)
  return 'older'
}

// Both statements must commit together. Destination keys lie outside the source range.
const sources = 'project = ? AND ((length(day) = 10 AND day < ?) OR (length(day) = 7 AND day < ?))'
export function rollup(registry: Registry, now: Date, project: string) {
  const { daily, monthly } = boundaries(now, registry.catalog.retention[project])
  const cutoffs = [project, daily, monthly]
  return [
    {
      sql: `INSERT INTO counts (project, event, day, attributes, total)
        SELECT project, event, CASE WHEN day < ? THEN 'older' ELSE substr(day, 1, 7) END,
               attributes, sum(total)
        FROM counts WHERE ${sources}
        GROUP BY 1, 2, 3, 4
        ON CONFLICT (project, day, event, attributes)
        DO UPDATE SET total = counts.total + excluded.total`,
      args: [monthly, ...cutoffs]
    },
    { sql: 'DELETE FROM counts WHERE ' + sources, args: cutoffs }
  ]
}

export function pendingRollups(registry: Registry, rows: { project: string; day: string }[], now: Date) {
  const due = new Set<string>()
  const limits = new Map<string, ReturnType<typeof boundaries>>()
  for (const { project, day } of rows) {
    if (!registry.isProject(project)) throw new Error('Unknown stored project')
    const limit = limits.get(project) ?? boundaries(now, registry.catalog.retention[project])
    limits.set(project, limit)
    if ((day.length === 10 && day < limit.daily) || (day.length === 7 && day < limit.monthly))
      due.add(project)
  }
  return [...due].flatMap((project) => rollup(registry, now, project))
}
