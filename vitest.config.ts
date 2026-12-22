import { fileURLToPath } from 'node:url'
import { mergeConfig, defineConfig, configDefaults } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      // .claude/worktrees: the agents' copies of the repository, with their own tests.
      exclude: [...configDefaults.exclude, 'e2e/**', '.claude/worktrees/**'],
      root: fileURLToPath(new URL('./', import.meta.url)),
    },
  }),
)
