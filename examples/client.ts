import { createClient } from '@open-analytics/client-node'
import { definitions } from './projects.ts'

const analytics = createClient({ origin: 'https://analytics.example.org', projects: definitions })

export function afterBuild(optedIn: boolean, mode: 'debug' | 'release') {
  return analytics.count({
    project: 'example-cli',
    event: 'build',
    attributes: { mode, target: 'native' },
    optedIn
  })
}
