import type { ProjectDefinitions } from '@open-analytics/core'

// Each group is one independently stored breakdown. The first is used for totals.
export const definitions = {
  'example-cli': {
    retention: { dailyMonths: 2, monthlyMonths: 12 },
    events: {
      build: {
        purpose: 'Measure use of build modes across toolchains.',
        attributes: { mode: ['debug', 'release'], target: ['native', 'web'] },
        groupBy: [['mode', 'target']]
      },
      check: {
        purpose: 'Measure use of automatic fixes.',
        attributes: { fix: ['on', 'off'] },
        groupBy: [['fix']]
      }
    }
  },
  'example-editor': {
    retention: { dailyMonths: 1, monthlyMonths: 6 },
    events: {
      build: {
        purpose: 'Compare manual builds with automatic builds.',
        attributes: { trigger: ['manual', 'automatic'] },
        groupBy: [['trigger']]
      }
    }
  }
} as const satisfies ProjectDefinitions
