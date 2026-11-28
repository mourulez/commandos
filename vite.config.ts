import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  // Relative asset URLs so `dist/` can be served from any path. Only affects the build.
  base: './',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Generated assets (tools/ output), outside src so they stay out of the source tree.
      '@assets': fileURLToPath(new URL('./assets', import.meta.url)),
    },
  },
})
