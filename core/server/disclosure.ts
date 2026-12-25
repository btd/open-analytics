// Never expose a full Worker binding object or process.env through the API.
export type Settings = {
  OPERATOR?: string
  CONTACT?: string
  SOURCE_URL?: string
  HISTORY_URL?: string
  DEPLOYMENT_RUN_URL?: string
  HOSTING?: string
  LOG_RETENTION?: string
  BACKUP_RETENTION?: string
  PAUSE_WRITES?: string
  LOCAL_DEMO?: string
}

function publicLink(source: string | undefined) {
  if (!source?.startsWith('https://')) return undefined
  try {
    const url = new URL(source)
    return url.username || url.password ? undefined : url.href
  } catch {
    return undefined
  }
}

export function disclosure(settings: Settings) {
  const details = {
    operator: settings.OPERATOR?.trim(),
    contact: settings.CONTACT?.trim(),
    source: publicLink(settings.SOURCE_URL?.trim()),
    hosting: settings.HOSTING?.trim(),
    logs: settings.LOG_RETENTION?.trim(),
    backups: settings.BACKUP_RETENTION?.trim()
  }
  const complete = Object.values(details).every(Boolean)
  const demo = settings.LOCAL_DEMO === 'true'
  const state =
    settings.PAUSE_WRITES === 'true'
      ? 'paused'
      : demo
        ? 'local-demo'
        : complete
          ? 'enabled'
          : 'missing-disclosure'
  return {
    ...details,
    state,
    history: publicLink(settings.HISTORY_URL?.trim()),
    run: publicLink(settings.DEPLOYMENT_RUN_URL?.trim())
  }
}
