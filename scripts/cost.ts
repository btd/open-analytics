import { retainedRowsFor, maxRows } from '@open-analytics/core'
import { definitions } from '../examples/projects.ts'

// See OPERATIONS.md for Cloudflare prices, assumptions and exclusions.
export const retainedRows = retainedRowsFor(definitions)

const maxGroups = Math.max(
  ...Object.values(definitions).flatMap(({ events }) =>
    Object.values(events).map((event) => event.groupBy.length)
  )
)

export function estimate(
  events: number,
  reports: number,
  other: number,
  rows: number,
  writesPerEvent = maxGroups
) {
  const values = [events, reports, other, rows, writesPerEvent]
  if (!values.every((x) => Number.isSafeInteger(x) && x >= 0) || !writesPerEvent) {
    throw new Error('Expected nonnegative integers and at least one write per event')
  }
  const refreshes = 24
  const requests = events + reports + other + refreshes
  const reads = refreshes * Math.min(rows, maxRows + 1) + events * writesPerEvent
  const writes = events * writesPerEvent
  const usage = {
    workerInvocations: [requests, 100_000],
    d1RowsRead: [reads, 5_000_000],
    d1RowsWritten: [writes, 100_000],
    kvReads: [reports, 100_000],
    kvWrites: [refreshes, 1_000]
  }
  const withinDailyQuotas = Object.values(usage).every(([used, quota]) => used <= quota)
  return { usage, withinDailyQuotas, oversizedSnapshot: rows > maxRows }
}

if (import.meta.main) {
  const args = process.argv.slice(2).map(Number)
  if (args.length && args.length !== 4 && args.length !== 5) {
    throw new Error(
      'Usage: node scripts/cost.ts acceptedEvents reportReads otherRequests storedRows [writesPerEvent]'
    )
  }
  const [events = 10_000, reports = 1_440, other = 2_000, rows = retainedRows, writes = maxGroups] = args
  const result = estimate(events, reports, other, rows, writes)
  console.log('Maximum aggregate rows after refresh:', retainedRows)
  console.log('Typical daily demand excluding rollover work. See OPERATIONS.md for assumptions.')
  console.table(
    Object.fromEntries(
      Object.entries(result.usage).map(([name, [used, quota]]) => [
        name,
        { estimated: used, free: quota, percent: ((100 * used) / quota).toFixed(2) }
      ])
    )
  )
  console.log(
    result.withinDailyQuotas ? 'Within modeled daily quotas.' : 'Free quotas may interrupt service.'
  )
  if (result.oversizedSnapshot) console.warn('Snapshot row cap exceeded. Refresh will fail.')
}
