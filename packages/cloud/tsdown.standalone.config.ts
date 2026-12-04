import { fileURLToPath } from 'node:url'

import { defineConfig } from 'tsdown'
import vue from 'unplugin-vue/rolldown'

export default defineConfig({
  entry: {
    server: './src/runtime/node/main.ts',
    services: './src/runtime/node/services/main.ts',
    // Forevector: the operator command ships in the image, so a team approves and grants its first
    // administrator with `docker compose exec server node admin.mjs grant <email>`.
    admin: './src/runtime/node/admin.ts',
    // Forevector: the collaboration relay's worker thread, which the server starts beside it.
    'relay-worker': './src/runtime/node/relay-worker.ts'
  },
  platform: 'node',
  format: ['esm'],
  dts: false,
  sourcemap: true,
  clean: true,
  outDir: './dist-standalone',
  target: 'node22',
  deps: { alwaysBundle: [/.*/], neverBundle: [/^node:/] },
  plugins: [vue()],
  inputOptions: {
    resolve: {
      alias: {
        '#cloud': fileURLToPath(new URL('./src', import.meta.url))
      }
    }
  }
})
