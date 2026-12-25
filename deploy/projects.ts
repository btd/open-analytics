import type { Config } from '@open-analytics/core'

// Replace this example with public categories reviewed for your project.
export const config = {
  projects: {
    tools: {
      retention: { dailyMonths: 1, monthlyMonths: 6 },
      events: {
        build: {
          purpose: 'Count completed builds by mode.',
          attributes: { mode: ['debug', 'release'] },
          groupBy: [['mode']]
        }
      }
    }
  }
} as const satisfies Config

export const projects = config.projects
