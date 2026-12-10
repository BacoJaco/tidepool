// @ts-check
import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default ts.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/target/**',
      'apps/desktop/src-tauri/gen/**',
      'packages/core/types/db.ts',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  prettier,
  ...svelte.configs.prettier,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node, __APP_VERSION__: 'readonly' },
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: { parser: ts.parser, extraFileExtensions: ['.svelte'] },
    },
    rules: {
      // §14.1: never render user content as HTML.
      'svelte/no-at-html-tags': 'error',
    },
  },
  {
    // §6.5: the tray popup never touches the server; it asks the host window over the bus.
    files: ['apps/desktop/src/popup/**', 'apps/desktop/src/bus/**'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@tidepool/core',
              allowTypeImports: true,
              message:
                'The popup may only import types from @tidepool/core (use @tidepool/core/i18n for strings).',
            },
          ],
          patterns: [
            {
              group: ['@supabase/*', 'dexie'],
              message: 'The popup must not reach the server or the cache.',
            },
            {
              group: ['**/host/**', '**/platform/**'],
              message: 'The popup must not import host code.',
            },
          ],
        },
      ],
    },
  },
  {
    // §5: packages/core must stay framework- and platform-agnostic.
    files: ['packages/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['svelte', 'svelte/*'], message: 'packages/core must not import Svelte.' },
            { group: ['@tauri-apps/*'], message: 'packages/core must not import Tauri APIs.' },
          ],
        },
      ],
    },
  },
);
