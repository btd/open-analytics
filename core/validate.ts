import type { Definition, ProjectDefinitions } from './schema.ts'

export const maxRows = 10_000

function requireValue(condition: unknown, path: string, reason: string): asserts condition {
  if (!condition) throw new Error(`${path}: ${reason}`)
}

function object(value: unknown, path: string, fields?: string[]): asserts value is Record<string, unknown> {
  requireValue(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.getPrototypeOf(value) === Object.prototype,
    path,
    'expected a plain object'
  )
  if (fields) {
    for (const key of Object.keys(value))
      requireValue(fields.includes(key), path + '.' + key, 'unknown field')
    for (const key of fields) requireValue(Object.hasOwn(value, key), path + '.' + key, 'missing field')
  }
}

function strings(value: unknown, path: string): asserts value is string[] {
  requireValue(Array.isArray(value), path, 'expected an array')
  const seen = new Set<string>()
  for (const [i, item] of value.entries()) {
    requireValue(typeof item === 'string' && item.trim(), path + '[' + i + ']', 'expected a nonblank string')
    requireValue(!seen.has(item), path + '[' + i + ']', 'duplicate value')
    seen.add(item)
  }
}

export function validateDefinition(schema: unknown, path = 'event'): asserts schema is Definition {
  object(schema, path, ['purpose', 'attributes', 'groupBy'])
  requireValue(
    typeof schema.purpose === 'string' && schema.purpose.trim(),
    path + '.purpose',
    'explain why this event is counted'
  )
  object(schema.attributes, path + '.attributes')
  const unused = new Set(Object.keys(schema.attributes))
  for (const [key, values] of Object.entries(schema.attributes)) {
    const field = path + '.attributes.' + key
    requireValue(key.trim(), field, 'empty attribute name')
    strings(values, field)
    requireValue(values.length, field, 'declare at least one allowed value')
  }
  requireValue(
    Array.isArray(schema.groupBy) && schema.groupBy.length,
    path + '.groupBy',
    'use at least one group, or [[]] for totals'
  )
  const seen = new Set<string>()
  for (const [i, group] of schema.groupBy.entries()) {
    const field = path + '.groupBy[' + i + ']'
    strings(group, field)
    const name = JSON.stringify([...group].sort())
    requireValue(!seen.has(name), field, 'duplicate grouping')
    seen.add(name)
    for (const key of group) {
      requireValue(Object.hasOwn(schema.attributes, key), field, 'undeclared attribute ' + key)
      unused.delete(key)
    }
  }
  if (unused.size) throw new Error(path + '.attributes: unused keys ' + [...unused].join(', '))
}

function combinations(event: Definition) {
  return event.groupBy.reduce(
    (total, keys) => total + keys.reduce((n, key) => n * event.attributes[key].length, 1),
    0
  )
}

export function retainedRowsFor(config: ProjectDefinitions) {
  return Object.values(config).reduce((sum, { events, retention }) => {
    const groups = Object.values(events).reduce((n, event) => n + combinations(event), 0)
    return sum + groups * (31 * retention.dailyMonths + retention.monthlyMonths + 1)
  }, 0)
}

export function validateProjects(config: unknown): asserts config is ProjectDefinitions {
  object(config, 'projects')
  requireValue(Object.keys(config).length, 'projects', 'configure at least one project before deployment')
  for (const [id, project] of Object.entries(config)) {
    const path = 'projects.' + id
    requireValue(/^[a-z0-9-]+$/.test(id), path, 'use lowercase letters, digits and hyphens')
    object(project, path)
    for (const key of Object.keys(project)) {
      requireValue(
        ['name', 'repository', 'retention', 'events'].includes(key),
        path + '.' + key,
        'unknown field'
      )
    }
    if ('name' in project)
      requireValue(typeof project.name === 'string' && project.name.trim(), path + '.name', 'expected a name')
    if ('repository' in project) {
      let url: URL | undefined
      try {
        url = new URL(String(project.repository))
      } catch {
        /* use the contextual error below */
      }
      requireValue(
        typeof project.repository === 'string' &&
          url?.protocol === 'https:' &&
          !url.username &&
          !url.password,
        path + '.repository',
        'expected a public HTTPS URL'
      )
    }
    object(project.retention, path + '.retention', ['dailyMonths', 'monthlyMonths'])
    for (const [key, months] of Object.entries(project.retention)) {
      requireValue(
        typeof months === 'number' && Number.isSafeInteger(months) && months >= 0,
        path + '.retention.' + key,
        'expected a nonnegative whole number'
      )
    }
    object(project.events, path + '.events')
    requireValue(Object.keys(project.events).length, path + '.events', 'declare at least one event')
    for (const [event, schema] of Object.entries(project.events)) {
      const field = path + '.events.' + event
      requireValue(/^[a-z0-9-]+$/.test(event), field, 'use lowercase letters, digits and hyphens')
      validateDefinition(schema, field)
    }
  }
  const capacity = retainedRowsFor(config as ProjectDefinitions)
  requireValue(
    capacity <= maxRows,
    'projects',
    `estimated ${capacity} retained rows exceed snapshot limit ${maxRows}`
  )
}
