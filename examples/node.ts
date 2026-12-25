import { init } from '@btd/oa-server-node'
import { definitions } from './projects.ts'

init({ projects: definitions }, { port: Number(process.env.PORT ?? 8787) })
