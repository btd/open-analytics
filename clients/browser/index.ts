import type { ProjectDefinitions } from '@open-analytics/core'
import { client, type ClientOptions } from '@open-analytics/core/client'

// A privacy preference overrides app consent. Recheck it for every event.
export function privacyRequested(): boolean {
  const nav = globalThis.navigator as Navigator & { globalPrivacyControl?: boolean }
  const legacy =
    typeof window === 'undefined' ? undefined : (window as Window & { doNotTrack?: string }).doNotTrack
  return (
    nav?.globalPrivacyControl === true ||
    [nav?.doNotTrack, legacy].some((value) => value === '1' || value === 'yes')
  )
}

export function createClient<const P extends ProjectDefinitions>(options: ClientOptions<P>) {
  return client(options, async (url) => {
    if (typeof window === 'undefined' || privacyRequested()) return false
    const response = await window.fetch(url, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.timeout(1500)
    })
    return response.status === 204
  })
}
