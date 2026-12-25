import type { Definition, ProjectDefinition, ProjectDefinitions, Retention } from './schema.ts'
import { retainedRowsFor, validateProjects } from './validate.ts'

export type { Definition, ProjectDefinition, ProjectDefinitions, Retention } from './schema.ts'
export { maxRows, retainedRowsFor, validateProjects } from './validate.ts'

export type Config = { projects: ProjectDefinitions }

export function resolveConfig(config: Config) {
  if (!config || typeof config !== 'object' || !Object.hasOwn(config, 'projects'))
    throw new Error('config.projects is required')
  for (const key of Object.keys(config)) {
    if (key !== 'projects')
      throw new Error('config.' + key + ': unknown field, pass server options separately')
  }
  return resolveProjects(config.projects)
}

export function defineProject<const P extends ProjectDefinition>(project: P): P {
  validateProjects({ project })
  return project
}

export function resolveProjects(input: ProjectDefinitions) {
  validateProjects(input)
  // Each instance gets an independent, public data snapshot of the caller's configuration.
  const entries = Object.entries(structuredClone(input))
  const projects: Record<string, Record<string, Definition>> = Object.fromEntries(
    entries.map(([id, project]) => [id, project.events])
  )
  const retention: Record<string, Retention> = Object.fromEntries(
    entries.map(([id, project]) => [id, project.retention])
  )
  const projectInfo = Object.fromEntries(
    entries.map(([id, { name, repository }]) => [
      id,
      { ...(name && { name }), ...(repository && { repository }) }
    ])
  )
  const catalog = { projects, retention, projectInfo }
  function isProject(id: string) {
    return Object.hasOwn(projects, id)
  }
  function definition(id: string, event: string): Definition | undefined {
    if (isProject(id) && Object.hasOwn(projects[id], event)) return projects[id][event]
  }
  return {
    catalog,
    isProject,
    definition,
    retainedRows: retainedRowsFor(input),
    snapshotId: JSON.stringify(catalog)
  }
}

export type Registry = ReturnType<typeof resolveProjects>

export function validAttributes(schema: Definition, values: Record<string, string>, partial = false) {
  const keys = Object.keys(values)
  return (
    (partial || keys.length === Object.keys(schema.attributes).length) &&
    keys.every((key) => Object.hasOwn(schema.attributes, key) && schema.attributes[key].includes(values[key]))
  )
}
