import { defineConfig } from 'tsdown'

import { libraryConfig } from '@onnich/package-artifacts-tools/tsdown'

export default defineConfig(
  libraryConfig({
    entry: {
      timing: './src/timing.ts',
      random: './src/random.ts',
      arrays: './src/arrays.ts',
      json: './src/json.ts',
      errors: './src/errors.ts',
      records: './src/records.ts',
      async: './src/async.ts'
    }
  })
)
