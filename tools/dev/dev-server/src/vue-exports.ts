#!/usr/bin/env bun
/**
 * Forevector: asks a running development server for Vue files and fails on any it serves with more
 * than one default export, which stops the app from booting with "Identifier '.default' has
 * already been declared".
 *
 *   bun tools/dev/dev-server/src/vue-exports.ts [--url http://localhost:1440] [--hours 6 | --all] [files…]
 *
 * The cause is the server, not the file. When Vite restarts in place (on a `package.json` or
 * config change) and a plugin's `configureServer` throws before `vue()`'s runs, as the automation
 * plugin does when the new MCP child cannot bind the old server's port, the half-made server is
 * dropped but its file watcher keeps running its own `vue()` hot-update hook. That instance has no
 * `devServer`, so it compiles a `<script setup lang="ts">` to `export default …` and caches it in
 * the plugin's module-wide cache, under the descriptor `compiler-sfc`'s parse cache shares with the
 * live server; the live server then inlines it beside its own `export default _export_sfc(…)`.
 * Whichever watcher handles a change first wins, so an edit to any part of the file seems to fix
 * it. Only stopping and starting the server clears it.
 */
import { stat } from 'node:fs/promises'
import { relative, resolve } from 'node:path'

const ROOTS = ['src', 'packages']
const HOUR_MS = 3_600_000
const DEFAULT_HOURS = 6

/** How many top-level `export default` statements a served module holds. */
export function defaultExportCount(code: string): number {
  return code.match(/^export default\b/gm)?.length ?? 0
}

interface Options {
  url: string
  /** Files changed this recently are asked for; `null` asks for every Vue file. */
  hours: number | null
  files: string[]
}

export function parseArguments(args: readonly string[]): Options {
  const options: Options = { url: 'http://localhost:1440', hours: DEFAULT_HOURS, files: [] }
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (arg === '--url') options.url = args[++index] ?? options.url
    else if (arg === '--hours') options.hours = Number(args[++index] ?? DEFAULT_HOURS)
    else if (arg === '--all') options.hours = null
    else options.files.push(arg)
  }
  return options
}

async function vueFiles(root: string, hours: number | null): Promise<string[]> {
  const since = hours === null ? 0 : Date.now() - hours * HOUR_MS
  const files: string[] = []
  for (const base of ROOTS) {
    for await (const file of new Bun.Glob('**/*.vue').scan({ cwd: resolve(root, base) })) {
      if (file.includes('node_modules/') || file.includes('/dist/')) continue
      const path = resolve(root, base, file)
      if ((await stat(path)).mtimeMs >= since) files.push(path)
    }
  }
  return files.toSorted()
}

async function main(): Promise<number> {
  // Run from the repository root, as every `bun tools/…` script is.
  const root = process.cwd()
  const options = parseArguments(process.argv.slice(2))
  const files =
    options.files.length > 0
      ? options.files.map((file) => resolve(file))
      : await vueFiles(root, options.hours)
  const offenders: string[] = []
  for (const file of files) {
    const path = relative(root, file)
    const response = await fetch(new URL(path, `${options.url}/`))
    if (!response.ok) {
      console.warn(`${path}: the server answered ${response.status}`)
      continue
    }
    const count = defaultExportCount(await response.text())
    if (count > 1) offenders.push(`${path}: ${count} default exports`)
  }
  if (offenders.length === 0) {
    console.log(`${files.length} Vue files served with one default export each by ${options.url}.`)
    return 0
  }
  console.error(offenders.join('\n'))
  console.error(
    `\n${options.url} serves stale compiled scripts, left by a restart that failed in place ` +
      '(see this file). Stop the development server and start it again.'
  )
  return 1
}

if (import.meta.main) process.exit(await main())
