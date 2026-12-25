import { init } from '@open-analytics/server-cloudflare'
import { definitions } from './projects.ts'

export default init({ projects: definitions })
