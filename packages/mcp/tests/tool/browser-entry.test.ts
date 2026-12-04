import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { repoPath } from '@open-pencil/test-support/paths'

/**
 * Forevector: the app loads `@open-pencil/mcp/tools` in the browser (tool descriptors, the client
 * token), so nothing that entry imports, within this package, may reach a Node built-in: a
 * `node:readline` import in a shared chunk stopped the editor from booting.
 */
const SOURCE = repoPath('packages/mcp/src')
const transpiler = new Bun.Transpiler({ loader: 'ts' })

function localPath(from: string, specifier: string): string | null {
  if (specifier.startsWith('#mcp/')) return join(SOURCE, `${specifier.slice('#mcp/'.length)}.ts`)
  if (specifier.startsWith('.')) return `${resolve(dirname(from), specifier)}.ts`
  return null
}

/** The Node built-ins a module reaches through this package's own imports, with the importer. */
function nodeImports(entry: string): string[] {
  const seen = new Set<string>()
  const found: string[] = []
  const queue = [entry]
  while (queue.length > 0) {
    const file = queue.pop()
    if (!file || seen.has(file)) continue
    seen.add(file)
    for (const { path, kind } of transpiler.scanImports(readFileSync(file, 'utf8'))) {
      if (kind !== 'import-statement') continue
      if (path.startsWith('node:')) found.push(`${file.slice(SOURCE.length + 1)} → ${path}`)
      const next = localPath(file, path)
      if (next) queue.push(next)
    }
  }
  return found
}

describe('the tools entry', () => {
  test('reaches no Node built-in, so the app can load it in the browser', () => {
    expect(nodeImports(join(SOURCE, 'tool/index.ts'))).toEqual([])
  })
})
