import { execFileSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Resolve on each dev page load and once per production build. Keep the counter
// three digits wide, including when it wraps after 999 commits.
function gameVersion() {
  try {
    const count = execFileSync('git', ['rev-list', '--count', 'HEAD'], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return '0.' + String(Number(count) % 1000).padStart(3, '0')
  } catch {
    // Source archives have no Git history.
    return '0.000'
  }
}

export default defineConfig({
  // Relative asset URLs so `dist/` can be served from any path. Only affects the build.
  base: './',
  plugins: [
    vue(),
    {
      name: 'game-version',
      transformIndexHtml() {
        return [{ tag: 'meta', attrs: { name: 'game-version', content: gameVersion() } }]
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Generated assets (tools/ output), outside src so they stay out of the source tree.
      '@assets': fileURLToPath(new URL('./assets', import.meta.url)),
    },
  },
})
