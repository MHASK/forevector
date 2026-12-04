/** Command line, file and output helpers the benchmark scripts share; they run under Bun. */
import { argv, file, stdout, write } from 'bun'

/** Reads `--name value` options, each named in `defaults`, and positional arguments. */
export function readArgs(defaults: Record<string, string>): {
  options: Record<string, string>
  positionals: string[]
} {
  const options = { ...defaults }
  const positionals: string[] = []
  const args = argv.slice(2)
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] ?? ''
    if (!arg.startsWith('--')) {
      positionals.push(arg)
      continue
    }
    const name = arg.slice(2)
    if (!(name in defaults)) throw new Error(`Unknown option --${name}`)
    options[name] = args[++index] ?? ''
  }
  return { options, positionals }
}

export function readBytes(path: string): Promise<ArrayBuffer> {
  return file(path).arrayBuffer()
}

export async function writeBytes(path: string, bytes: Uint8Array): Promise<void> {
  await write(path, bytes)
}

/** Prints `value` as JSON on standard output. */
export async function printJSON(value: unknown): Promise<void> {
  await write(stdout, `${JSON.stringify(value, null, 2)}\n`)
}

/** CPU time this process has used, user and system, in milliseconds: steadier than wall time. */
export function cpuMs(): number {
  const { user, system } = process.cpuUsage()
  return (user + system) / 1000
}
