export type Definition = {
  purpose: string
  attributes: Record<string, readonly string[]>
  groupBy: readonly (readonly string[])[]
}

export type Retention = { dailyMonths: number; monthlyMonths: number }

export type ProjectDefinition = {
  name?: string
  repository?: string
  retention: Retention
  events: Record<string, Definition>
}

export type ProjectDefinitions = Record<string, ProjectDefinition>
