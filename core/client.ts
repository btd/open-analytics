import { resolveProjects, validAttributes, type ProjectDefinitions } from './index.ts'

export type ClientOptions<P extends ProjectDefinitions> = { origin: string; projects: P }
export type UsageEvent<P extends ProjectDefinitions> = {
  [K in keyof P]: {
    [E in keyof P[K]['events']]: {
      project: K
      event: E
      optedIn: boolean
      attributes: { [A in keyof P[K]['events'][E]['attributes']]: P[K]['events'][E]['attributes'][A][number] }
    }
  }[keyof P[K]['events']]
}[keyof P] & { project: string; event: string }

export function client<const P extends ProjectDefinitions>(
  { origin, projects }: ClientOptions<P>,
  send: (url: string) => Promise<boolean>
) {
  const registry = resolveProjects(projects)
  const url = new URL(origin)
  if (
    url.origin !== origin ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1'))
  ) {
    throw new Error('origin: use an HTTPS origin without a trailing slash, or HTTP on 127.0.0.1')
  }
  return {
    async count(input: UsageEvent<P>): Promise<boolean> {
      try {
        if (input.optedIn !== true) return false
        const { project, event, attributes } = input
        if (typeof project !== 'string' || typeof event !== 'string') return false
        const schema = registry.definition(project, event)
        const values = Object.fromEntries(Object.entries(attributes)) as Record<string, string>
        if (!schema || !validAttributes(schema, values)) return false
        const query = new URLSearchParams(values).toString()
        return await send(origin + '/v1/' + project + '/' + event + (query ? '?' + query : ''))
      } catch {
        return false
      }
    }
  }
}
