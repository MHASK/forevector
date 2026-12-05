import { defineConfig } from 'tsdown'

import { libraryConfig } from '@onnich/package-artifacts-tools/tsdown'

export default defineConfig(
  libraryConfig({
    entry: {
      index: './src/index.ts',
      'commands/index': './src/commands/index.ts',
      'library/index': './src/library/index.ts'
    },
    // A Node program: chunks keep rolldown's hashed names, and nothing is shaken out.
    platform: 'node',
    treeshake: false,
    hash: true,
    chunks: 'default',
    // The MCP server ships inside the CLI; Core and CanvasKit are the CLI's dependencies.
    alwaysBundle: ['@onnich/mcp', /^@onnich\/mcp\//],
    neverBundle: ['@onnich/core', /^@onnich\/core\//, '@onnich/canvaskit']
  })
)
