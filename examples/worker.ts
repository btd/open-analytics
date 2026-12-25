import { init } from '@btd/oa-server-cloudflare'
import { definitions } from './projects.ts'

export default init({ projects: definitions })
