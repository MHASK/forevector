// Builds the engine's WebAssembly module into wasm/, unless it is current with its sources.
//   bun scripts/wasm.ts [--check]
import { join } from 'node:path'

import { buildWasmModule } from '@onnich/package-artifacts-tools/wasm'

import { EXPORTS } from '../src/exports'

await buildWasmModule(
  {
    packageDir: join(import.meta.dir, '..'),
    library: 'onnich_html_engine',
    output: 'html-engine.wasm',
    // Blitz's dependencies export wasm-bindgen helpers the host never calls.
    exports: [...EXPORTS, 'memory'],
    vendored: ['vendor/blitz', 'vendor/taffy']
  },
  { check: process.argv.includes('--check') }
)
