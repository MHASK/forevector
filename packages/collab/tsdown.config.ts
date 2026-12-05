import { defineConfig } from 'tsdown'

import { libraryConfig } from '@onnich/package-artifacts-tools/tsdown'

export default defineConfig(
  libraryConfig({
    entry: {
      index: './src/index.ts',
      automation: './src/automation/index.ts'
    }
  })
)
