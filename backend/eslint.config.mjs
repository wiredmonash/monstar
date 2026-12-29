import js from '@eslint/js';
import globals from 'globals';
import prettierConfig from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  { linterOptions: { noInlineConfig: true } },
  // Global ignores
  {
    ignores: [
      'eslint.config.mjs',
      'vitest.config.ts',
      'node_modules/',
      'dist/',
      'build/',
    ],
  },
  // Configuration for TypeScript files (type-aware)
  {
    files: ['**/*.ts'],
    extends: [...tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.d.ts'],
    rules: { 'no-var': 'off' },
  },
  {
    files: ['src/domains/**/*.ts'],
    ignores: ['**/*.test.ts', 'src/domains/identity/users/user.service.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(\\.\\./|@domains/[^/]+/[^/]+/(?!.*\\.model$))',
              message: 'Import another subdomain from its index.ts.',
            },
          ],
        },
      ],
    },
  },
  prettierConfig
);
