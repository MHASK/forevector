import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  bundledPackages,
  bunLicense,
  carriesRevisions,
  mcpServerNotices,
  runtimeRevisions
} from '#release/forevector/mcp-notices'

import { resolveWorkspaceRoot } from '@open-pencil/package-artifacts-tools'

const root = await resolveWorkspaceRoot(import.meta.dirname)

function write(path: string, text: string) {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

describe('the notices the app carries for its MCP server', () => {
  test('name the LGPL libraries in the Bun runtime at the revisions it holds', () => {
    const revisions = runtimeRevisions()
    expect(revisions.bun).toBe(Bun.version)
    expect(revisions.webkit).toMatch(/^[0-9a-f]{40}$/)
    // Bun keeps the revisions as text in an executable it compiles, as in itself.
    const runtime = new Uint8Array(readFileSync(process.execPath))
    expect(carriesRevisions(runtime, revisions)).toBe(true)
    expect(carriesRevisions(new TextEncoder().encode('no runtime'), revisions)).toBe(false)

    const notices = mcpServerNotices({
      revisions,
      bunLicense: bunLicense(revisions.bun),
      packages: [],
      lgpl: readFileSync(join(root, 'LICENSES', 'LGPL-2.1-or-later.txt'), 'utf8')
    })
    expect(notices).toContain(`https://github.com/oven-sh/WebKit/tree/${revisions.webkit}`)
    expect(notices).toContain(`https://github.com/oven-sh/tinycc/tree/${revisions.tinycc}`)
    expect(notices).toContain('--runtime current')
    expect(notices).toContain('Bun statically links JavaScriptCore')
    expect(notices).toContain('GNU LESSER GENERAL PUBLIC LICENSE')
  })

  test('keep Bun’s own notice for the Bun that compiles the server', () => {
    expect(bunLicense(Bun.version)).toStartWith('Bun itself is MIT-licensed.')
    // The repository's NOTICE names the same revisions.
    const notice = readFileSync(join(root, 'NOTICE'), 'utf8')
    const { webkit, tinycc } = runtimeRevisions()
    expect(notice).toContain(webkit)
    expect(notice).toContain(tinycc)
    expect(() => bunLicense('0.0.1')).toThrow('bun-v0.0.1/LICENSE.md')
  })

  test('list each npm package a build read, and the forks among the workspace’s packages', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tomadora-notices-'))
    try {
      const store = join(dir, 'node_modules/.bun/@scope+lib@1.0.0/node_modules/@scope/lib')
      write(join(store, 'package.json'), '{"name":"@scope/lib","version":"1.0.0","license":"MIT"}')
      write(join(store, 'LICENSE'), 'MIT License text')
      write(join(store, 'dist/esm/package.json'), '{"type":"module"}')
      write(join(store, 'dist/esm/index.js'), '')
      const fork = join(dir, 'packages/taffy')
      write(join(fork, 'package.json'), '{"name":"@x/taffy","version":"2.0.0","license":"MIT"}')
      write(join(fork, 'release.json'), '{}')
      write(join(fork, 'dist/THIRD-PARTY-NOTICES.md'), 'Taffy notices')
      write(join(fork, 'dist/taffy.js'), '')
      write(join(dir, 'packages/core/package.json'), '{"name":"@x/core","version":"2.0.0"}')
      write(join(dir, 'packages/core/src/index.ts'), '')

      const packages = bundledPackages(
        dir,
        [
          `${store}/dist/esm/index.js`,
          'packages/taffy/dist/taffy.js',
          'packages/core/src/index.ts',
          'raw:/not/a/file'
        ],
        dir
      )
      expect(packages).toEqual([
        {
          name: '@scope/lib',
          version: '1.0.0',
          license: 'MIT',
          texts: ['MIT License text'],
          fork: false
        },
        { name: '@x/taffy', version: '2.0.0', license: 'MIT', texts: ['Taffy notices'], fork: true }
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
