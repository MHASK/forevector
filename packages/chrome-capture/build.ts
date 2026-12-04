/**
 * Builds the unpacked extension into `dist/`: the background, the popup and the capture script
 * bundled from `src/`, and the manifest, popup page, messages and icons copied from `static/`.
 * Load `dist/` with "Load unpacked" on chrome://extensions. Nothing is packed for a store.
 */
import { cp, rm } from 'node:fs/promises'
import { join } from 'node:path'

const root = import.meta.dir
const dist = join(root, 'dist')

await rm(dist, { recursive: true, force: true })
await cp(join(root, 'static'), dist, { recursive: true })

const builds = [
  // The background is a module service worker; the popup loads as a module script.
  { entry: 'src/background.ts', format: 'esm' },
  { entry: 'src/popup.ts', format: 'esm' },
  // Injected as a classic script, so it keeps everything inside one function.
  { entry: 'src/capture/entry.ts', format: 'iife', name: 'capture.js' }
] as const

for (const build of builds) {
  const result = await Bun.build({
    entrypoints: [join(root, build.entry)],
    outdir: dist,
    naming: 'name' in build ? build.name : '[name].js',
    format: build.format,
    target: 'browser',
    minify: false,
    sourcemap: 'none'
  })
  if (!result.success) {
    for (const log of result.logs) console.error(log)
    throw new Error(`Building ${build.entry} failed`)
  }
}
process.stdout.write(`Built the unpacked extension in ${dist}\n`)
