/**
 * Forevector: the server's own environment variables are named `TOMADORA_CLOUD_*` and
 * `TOMADORA_SERVICES_*`. A deployment set up before the rename names them `OPENPENCIL_CLOUD_*` and
 * `OPENPENCIL_SERVICES_*`, which are read when the new name is unset or empty.
 */
const RENAMED_PREFIXES = [
  ['TOMADORA_CLOUD_', 'OPENPENCIL_CLOUD_'],
  ['TOMADORA_SERVICES_', 'OPENPENCIL_SERVICES_']
] as const

/** What a variable was called before the rename, or undefined for one that kept its name. */
export function legacyEnvironmentName(name: string): string | undefined {
  for (const [current, legacy] of RENAMED_PREFIXES) {
    if (name.startsWith(current)) return `${legacy}${name.slice(current.length)}`
  }
  return undefined
}

/** The value of `name`, else of what it was called before the rename. */
export function environmentValue(
  environment: Readonly<Record<string, string | undefined>>,
  name: string
): string | undefined {
  const value = environment[name]
  if (value) return value
  const legacy = legacyEnvironmentName(name)
  return (legacy && environment[legacy]) || value
}
