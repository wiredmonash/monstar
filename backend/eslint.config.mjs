import js from '@eslint/js';
import globals from 'globals';
import prettierConfig from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  // Global ignores
  {
    ignores: [
      'eslint.config.mjs',
      'vitest.config.ts',
      'node_modules/',
      'dist/',
      'build/',
      'src/**/*.test.ts',
      'src/shared/testing/',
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
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/await-thenable': 'error',
    },
  },
  prettierConfig
);
