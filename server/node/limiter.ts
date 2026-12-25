import type { Allow } from '@open-analytics/core/server'

export function localLimiter(limit = 120, now = Date.now): Allow {
  const buckets = new Map<string, { expires: number; used: number }>()
  return (key) => {
    const time = now()
    let bucket = buckets.get(key)
    if (!bucket || time >= bucket.expires) {
      bucket = { expires: time + 60_000, used: 0 }
      buckets.set(key, bucket)
    }
    return ++bucket.used <= limit
  }
}
