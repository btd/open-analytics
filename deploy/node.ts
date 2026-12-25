import { init } from '@open-analytics/server-node'
import { config } from './projects.ts'

init(config, { host: '127.0.0.1', port: Number(process.env.PORT ?? 8787) })
