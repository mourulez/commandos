import { globalIgnores } from 'eslint/config'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import pluginVue from 'eslint-plugin-vue'
import pluginVitest from '@vitest/eslint-plugin'
import pluginOxlint from 'eslint-plugin-oxlint'
import skipFormatting from 'eslint-config-prettier/flat'

// To allow more languages other than `ts` in `.vue` files, uncomment the following lines:
// import { configureVueProject } from '@vue/eslint-config-typescript'
// configureVueProject({ scriptLangs: ['ts', 'tsx'] })
// More info at https://github.com/vuejs/eslint-config-typescript/#advanced-setup

export default defineConfigWithVueTs(
  {
    name: 'app/files-to-lint',
    files: ['**/*.{vue,ts,mts,tsx}'],
  },

  // .claude/worktrees: the agents' copies of the repository.
  globalIgnores(['**/dist/**', '**/dist-ssr/**', '**/coverage/**', '.claude/worktrees/**']),

  ...pluginVue.configs['flat/essential'],
  vueTsConfigs.recommended,

  {
    ...pluginVitest.configs.recommended,
    files: ['src/**/__tests__/*', 'tools/**/__tests__/*'],
  },

  ...pluginOxlint.buildFromOxlintConfigFile('.oxlintrc.json'),

  {
    name: 'app/engine-is-vue-free',
    files: ['src/engine/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'vue', message: 'src/engine must not depend on Vue. Talk to the UI via @/bridge.' },
            { name: 'pinia', message: 'src/engine must not depend on Pinia. Talk to the UI via @/bridge.' },
          ],
          patterns: [
            {
              group: ['vue/*', '@vue/*', 'pinia/*', '*.vue', '@/components/*', '@/stores/*'],
              message: 'src/engine must not depend on Vue or the UI. Talk to the UI via @/bridge.',
            },
          ],
        },
      ],
    },
  },

  {
    name: 'app/ui-does-not-import-engine',
    files: ['src/**/*.{ts,vue}'],
    ignores: ['src/engine/**', 'src/components/PixiCanvas.vue', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/engine', '@/engine/*'],
              message: 'Only PixiCanvas.vue mounts the engine. Talk to it via @/bridge.',
            },
          ],
        },
      ],
    },
  },

  {
    // After the UI rule: for the same files, the later `no-restricted-imports` wins.
    name: 'app/sim-is-pure',
    files: ['src/sim/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'pixi.js', message: 'src/sim is pure TypeScript: no rendering.' },
            { name: 'vue', message: 'src/sim is pure TypeScript: no Vue.' },
            { name: 'pinia', message: 'src/sim is pure TypeScript: no Pinia.' },
          ],
          patterns: [
            {
              group: ['pixi.js/*', 'vue/*', '@vue/*', 'pinia/*', '*.vue', '@/engine', '@/engine/*'],
              message: 'src/sim must not depend on rendering or the UI.',
            },
            {
              group: ['@/components/*', '@/stores/*', '@/bridge', '@/bridge/*'],
              message: 'src/sim must not depend on the UI; the engine drives it.',
            },
          ],
        },
      ],
    },
  },

  skipFormatting,
)
