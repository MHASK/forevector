import { describe, expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  BUNDLED_DEFINE,
  embedRuntimeReads,
  MCP_SERVER_NAME,
  mcpServerBuildCommand,
  mcpServerBundleConfig,
  serverArchitectures,
  serverFiles
} from '#release/forevector/mcp-server'

import { resolveWorkspaceRoot } from '@open-pencil/package-artifacts-tools'

const root = await resolveWorkspaceRoot(import.meta.dirname)

describe('the MCP server Tomadora ships', () => {
  test('is the program the desktop app looks for beside itself', async () => {
    const bundled = await readFile(join(root, 'desktop/src/host/bundled.rs'), 'utf8')
    expect(bundled).toContain(`pub const MCP_SERVER: &str = "${MCP_SERVER_NAME}";`)
    expect(mcpServerBundleConfig('/t/out')).toEqual({
      bundle: {
        externalBin: [`/t/out/${MCP_SERVER_NAME}`],
        resources: { '/t/out/tomadora-mcp-NOTICES.md': 'notices/tomadora-mcp-NOTICES.md' }
      }
    })
  })

  test('tells the server it comes with the app, whose health names no package to install', async () => {
    const server = await readFile(join(root, 'packages/mcp/src/server.ts'), 'utf8')
    expect(server).not.toContain('installCommand')
    expect(BUNDLED_DEFINE).toEqual({ 'process.env.TOMADORA_MCP_BUNDLED': '"1"' })
  })

  test('names each executable as Tauri looks for it', () => {
    expect(serverFiles('/o/tomadora-mcp', 'aarch64-apple-darwin')).toEqual([
      '/o/tomadora-mcp-aarch64-apple-darwin'
    ])
    // Cargo builds each architecture of a universal app with its own executable.
    expect(serverFiles('/o/tomadora-mcp', 'universal-apple-darwin')).toEqual([
      '/o/tomadora-mcp-aarch64-apple-darwin',
      '/o/tomadora-mcp-x86_64-apple-darwin',
      '/o/tomadora-mcp-universal-apple-darwin'
    ])
    expect(serverArchitectures('x86_64-apple-darwin')).toEqual(['x86_64-apple-darwin'])
    expect(mcpServerBuildCommand('universal-apple-darwin', '/a b/out')).toBe(
      'bun tools/release/release-packages/src/forevector/mcp-server.ts --target universal-apple-darwin --out "/a b/out"'
    )
  })

  test('embeds the JSON a module requires at run time', () => {
    const source = [
      "import { createRequire } from 'module';",
      'const require = createRequire(import.meta.url);',
      "const patch = require('../data/patch.json');",
      'const props = require("mdn-data/css/properties.json");',
      "const other = require('./helper.js');"
    ].join('\n')
    expect(embedRuntimeReads(source)).toBe(
      [
        `import __tomadora_embedded_0 from "../data/patch.json" with { type: 'json' };`,
        `import __tomadora_embedded_1 from "mdn-data/css/properties.json" with { type: 'json' };`,
        "import { createRequire } from 'module';",
        'const require = createRequire(import.meta.url);',
        'const patch = __tomadora_embedded_0;',
        'const props = __tomadora_embedded_1;',
        "const other = require('./helper.js');"
      ].join('\n')
    )
    // A require that is not `createRequire`'s is the bundler's to resolve.
    expect(embedRuntimeReads("const data = require('./data.json')")).toBeNull()
  })

  test('embeds a WebAssembly file a module loads from beside itself', () => {
    const source =
      '#!/usr/bin/env node\nvar MODULE_URL = new URL("./taffy.wasm", import.meta.url);\n'
    expect(embedRuntimeReads(source)).toBe(
      [
        '#!/usr/bin/env node',
        `import __tomadora_embedded_0 from "./taffy.wasm" with { type: 'file' };`,
        'var MODULE_URL = Bun.pathToFileURL(__tomadora_embedded_0);',
        ''
      ].join('\n')
    )
    // Other files beside a module, such as a worker, stay as they are.
    expect(embedRuntimeReads("new Worker(new URL('./worker.js', import.meta.url))")).toBeNull()
  })
})
