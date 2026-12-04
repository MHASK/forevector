/**
 * Builds the extension into `dist/`: `extension.js`, which VS Code loads (CommonJS for Node, with
 * the editor's own `vscode` module left out), and `webview.js`, the editor page's script. Nothing
 * is packed into a `.vsix` or published; run it with `code --extensionDevelopmentPath=packages/ide`.
 */
import { rm } from 'node:fs/promises'
import { join } from 'node:path'

const root = import.meta.dir
const dist = join(root, 'dist')

await rm(dist, { recursive: true, force: true })

async function build(config: Bun.BuildConfig): Promise<void> {
  const result = await Bun.build({ ...config, outdir: dist, minify: false, sourcemap: 'none' })
  if (result.success) return
  for (const log of result.logs) console.error(log)
  throw new Error(`Building ${String(config.naming)} failed`)
}

await build({
  entrypoints: [join(root, 'src/extension.ts')],
  target: 'node',
  format: 'cjs',
  external: ['vscode'],
  naming: 'extension.js'
})
await build({
  entrypoints: [join(root, 'src/webview/main.ts')],
  target: 'browser',
  format: 'iife',
  naming: 'webview.js'
})
process.stdout.write(`Built the extension in ${dist}\n`)
