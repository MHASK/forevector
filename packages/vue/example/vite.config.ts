import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

import { onnich } from '@onnich/core/node/vite'

export default defineConfig({
  plugins: [vue(), onnich()],
  server: {
    port: 3333
  }
})
