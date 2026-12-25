# @open-analytics/client-browser

MIT-licensed opt-in event client. The browser client honors Global Privacy Control and Do Not Track. It stays silent during server-side rendering.

```ts
import { createClient } from '@open-analytics/client-browser'
import { projects } from './projects.ts'

const analytics = createClient({ origin: 'https://analytics.example.org', projects })

export function afterRun(optedIn = false) {
  return analytics.count({ project: 'tools', event: 'run', attributes: {}, optedIn })
}
```

Use the same public definitions as the collector. Keep server code and credentials out of the application bundle. Show the actual destination, action and public attributes before asking for consent. Check the current choice on every call. The service can observe network metadata. A false result should leave the application fully functional.
