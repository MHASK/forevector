/**
 * The server's own environment variables are named `ONNICH_CLOUD_*` and `ONNICH_SERVICES_*`. A
 * deployment set up before the rename names them with an older prefix, read when the new name is
 * unset or empty; a configuration file's `from_env` may name a variable under any of them.
 *
 * TODO(beta.7): read the `ONNICH_` names alone, once the deployed servers' environments use them
 * (`flip.md` lists the keys).
 */
const PREFIX_NAMES = [
  ['ONNICH_CLOUD_', 'TOMADORA_CLOUD_', 'OPENPENCIL_CLOUD_'],
  ['ONNICH_SERVICES_', 'TOMADORA_SERVICES_', 'OPENPENCIL_SERVICES_']
] as const

/** The names a variable goes by, the current one first; only itself for one that kept its name. */
export function environmentNames(name: string): string[] {
  for (const names of PREFIX_NAMES) {
    const prefix = names.find((candidate) => name.startsWith(candidate))
    if (prefix) return names.map((other) => `${other}${name.slice(prefix.length)}`)
  }
  return [name]
}

/** The value of `name` under its current name, else under an older one. */
export function environmentValue(
  environment: Readonly<Record<string, string | undefined>>,
  name: string
): string | undefined {
  for (const candidate of environmentNames(name)) {
    const value = environment[candidate]
    if (value) return value
  }
  return environment[name]
}
