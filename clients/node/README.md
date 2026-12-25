# @open-analytics/client-node

MIT-licensed opt-in event client. The Node.js client honors DO_NOT_TRACK=1.

```ts
import { createClient } from '@open-analytics/client-node'
import { projects } from './projects.ts'

const analytics = createClient({ origin: 'https://analytics.example.org', projects })

export function afterRun(optedIn = false) {
  return analytics.count({ project: 'tools', event: 'run', attributes: {}, optedIn })
}
```

Use the same public definitions as the collector. Keep server code and credentials out of the application bundle. Show the actual destination, action and public attributes before asking for consent. Check the current choice on every call. The service can observe network metadata. A false result should leave the application fully functional.
