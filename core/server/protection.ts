// Keys are derived from validated projects only. No visitor identifiers.
export type Allow = (key: string) => boolean | Promise<boolean>
