import { env } from 'node:process'
import type { ProjectDefinitions } from '@open-analytics/core'
import { client, type ClientOptions } from '@open-analytics/core/client'

export function createClient<const P extends ProjectDefinitions>(options: ClientOptions<P>) {
  return client(options, async (url) => {
    if (env.DO_NOT_TRACK === '1') return false
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(1500)
    })
    return response.status === 204
  })
}
