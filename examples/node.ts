import { init } from '@open-analytics/server-node'
import { definitions } from './projects.ts'

init({ projects: definitions }, { port: Number(process.env.PORT ?? 8787) })
