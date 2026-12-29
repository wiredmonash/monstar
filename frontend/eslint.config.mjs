// @ts-check
import angular from '@angular-eslint/eslint-plugin';
import angularTemplate from '@angular-eslint/eslint-plugin-template';
import angularTemplateParser from '@angular-eslint/template-parser';
import eslint from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import prettierConfig from 'eslint-config-prettier';
import { readFileSync } from 'node:fs';
import tseslint from 'typescript-eslint';

const routes = readFileSync(
  new URL('src/app/app.routes.ts', import.meta.url),
  'utf8'
);
const pages = [
  ...new Set(
    Array.from(
      routes.matchAll(/import\(\s*'(@features\/[^']+)'\s*\)/g),
      ([, path]) => path
    )
  ),
];

export default [
  { linterOptions: { noInlineConfig: true } },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    plugins: {
      '@angular-eslint': angular,
      '@typescript-eslint': tseslint.plugin,
    },
    rules: {
      ...eslint.configs.recommended.rules,
      ...tseslint.configs.recommended.reduce(
        (acc, config) => ({ ...acc, ...config.rules }),
        {}
      ),
      ...angular.configs.recommended.rules,
      '@angular-eslint/prefer-standalone': 'error',
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-empty-object-type': 'off',
    },
  },
  {
    files: ['**/*.spec.ts'],
    rules: { '@angular-eslint/component-class-suffix': 'off' },
  },
  {
    files: ['**/*.html'],
    languageOptions: {
      parser: angularTemplateParser,
    },
    plugins: {
      '@angular-eslint/template': angularTemplate,
    },
    rules: {
      ...angularTemplate.configs.recommended.rules,
      '@angular-eslint/template/eqeqeq': [
        'error',
        { allowNullOrUndefined: true },
      ],
      '@angular-eslint/template/click-events-have-key-events': 'off',
      '@angular-eslint/template/interactive-supports-focus': 'off',
    },
  },
  {
    files: ['src/app/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@features/**',
                '**/features/**',
                '@layout/**',
                '**/layout/**',
              ],
              message: 'shared/ cannot import from features/ or layout/.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/app/features/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@layout/**', '**/layout/**'],
              message: 'features/ cannot import from layout/.',
            },
            {
              group: pages,
              message: "A feature cannot import another feature's page.",
            },
          ],
        },
      ],
    },
  },
  {
    ignores: [
      'dist/',
      'node_modules/',
      '.angular/',
      'coverage/',
      '*.config.js',
      '*.config.mjs',
    ],
  },
  prettierConfig,
];
