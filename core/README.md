# @open-analytics/core

MIT-licensed project definitions, validation and storage estimates. Server packages depend on core and export their own `init()` and `defineProject()`. Use core directly for definitions shared by an application and a collector.

```ts
import { defineProject, retainedRowsFor } from '@open-analytics/core'

export const projects = {
  tools: defineProject({
    retention: { dailyMonths: 2, monthlyMonths: 12 },
    events: {
      build: {
        purpose: 'Compare use of build modes.',
        attributes: { mode: ['debug', 'release'] },
        groupBy: [['mode']]
      }
    }
  })
}

console.log(retainedRowsFor(projects)) // 150
```

Everything in a project definition is public. Declare only fixed, safe categories. Each grouping increments a separate counter. The first grouping supplies unfiltered totals. Older daily and monthly periods are combined irreversibly. The maximum is 10,000 retained counters per deployment. `validateProjects(projects)` checks the entire deployment and throws on invalid configuration.
