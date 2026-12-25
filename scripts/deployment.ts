import { main } from '../deploy/deployment.ts'
export { record, snapshot, verify } from '../deploy/deployment.ts'

if (import.meta.main) await main()
