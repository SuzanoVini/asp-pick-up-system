// Fast lint tier. Everything here runs without type information, which is
// what keeps it quick enough for a pre-commit hook. The rules that need the
// type checker live in eslint.typed.config.mjs and run on their own script.
//
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import quality from './eslint-rules/index.cjs';

export default defineConfig([
  {
    languageOptions: {
      parserOptions: { tsconfigRootDir: import.meta.dirname },
      // js.configs.recommended turns on no-undef, which knows nothing about
      // the runtime this project targets -- without this, every console or
      // process reference is reported as an undefined variable. Declare what
      // the code actually uses. When the list outgrows a handful, install the
      // `globals` package and spread globals.node or globals.browser instead.
      globals: { ...globals.browser, ...globals.node },
    },
  },
  js.configs.recommended,
  ...tseslint.configs.strict,

  {
    // import-x resolves TypeScript path aliases so no-unresolved is accurate.
    // Resolved paths catch relative imports as well as the @/* alias.
    plugins: { 'import-x': importX },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver()],
    },
    rules: {
      'import-x/no-unresolved': 'error',
      'import-x/no-duplicates': 'error',
      'import-x/no-restricted-paths': [
        'error',
        {
          basePath: import.meta.dirname,
          zones: [
            {
              target: ['./app/components/**/*', './app/**/page.tsx', './app/**/layout.tsx'],
              from: ['./app/lib/supabase/client.ts', './app/lib/supabase/server.ts'],
              message: 'Use a data hook, repository, or service from presentation code.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'app/**/*.{js,jsx,ts,tsx,mjs,cjs}',
      'middleware.ts',
      'e2e/**/*.{ts,tsx}',
      '__tests__/**/*.{ts,tsx}',
    ],
    plugins: { quality },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-var': 'error',
      'prefer-const': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      complexity: ['error', 12],
      'max-depth': ['error', 4],
      'max-statements': ['error', 20],
      'max-params': ['error', 4],
      'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }],
      'max-nested-callbacks': ['error', 3],
      'quality/max-lines': ['error', { max: 350 }],
      'quality/no-direct-console': ['error', { logger: 'logger from @/lib/logger' }],
      'quality/no-direct-data-access': [
        'error',
        {
          modules: ['@/lib/supabase/client', '@/lib/supabase/server'],
          bindings: ['createClient'],
          layers: ['/app/components/'],
          extensions: ['.tsx'],
        },
      ],
    },
  },
  {
    // The log adapter itself, and anything that has to log before the rest of
    // the infrastructure is reachable. This block MUST come after the block
    // that turns the rule on: for a file matched by both, flat config applies
    // the later block's rules last, so an "off" placed earlier is silently
    // overridden by the "error" that follows it.
    files: ['app/lib/logger.ts'],
    rules: {
      'quality/no-direct-console': 'off',
    },
  },
  {
    // The same file budget for test files, with the same limit. Also placed after the
    // "error" block for the same ordering reason. Two glob branches, because
    // a file counts as a test either by suffix or by directory -- and the
    // suffix branch alone misses test-support files that live in __tests__/
    // without being *.test.ts themselves.
    files: [
      '**/*.{test,spec}.{js,jsx,ts,tsx}',
      'e2e/**/*.{ts,tsx}',
      '**/{__tests__,__mocks__,fixtures,mocks}/**/*.{ts,tsx}',
    ],
    plugins: { quality },
    rules: {
      'quality/max-lines': ['error', { max: 350, includeTests: true }],
    },
  },
  {
    files: [
      '**/*.{test,spec}.{js,jsx,ts,tsx}',
      '**/{__tests__,__mocks__,fixtures,mocks}/**/*.{js,jsx,ts,tsx}',
      'e2e/**/*.{ts,tsx}',
      'jest.setup.js',
    ],
    languageOptions: { globals: globals.jest },
    rules: {
      // These three fire heavily on describe/it nesting and on long arrange
      // sections without pointing at a real problem. complexity, max-depth
      // and max-params stay on for tests -- they were not part of the noise.
      'max-statements': 'off',
      'max-lines-per-function': 'off',
      'max-nested-callbacks': 'off',
      // no-restricted-paths has no concept of a test file the way the
      // quality/* rules do, and fixtures legitimately import schema objects
      // directly.
      'import-x/no-restricted-paths': 'off',
    },
  },
  {
    // Temporary: the route board rewrite splits these two files.
    files: [
      'app/route-management/page/RouteManagementBoard.tsx',
      'app/actions/route-management.ts',
    ],
    rules: {
      'quality/max-lines': 'off',
      'max-lines-per-function': 'off',
      'max-statements': 'off',
      complexity: 'off',
    },
  },
  {
    files: ['eslint-rules/**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { module: 'readonly', require: 'readonly' },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  globalIgnores([
    // Agent harness files, vendored automation and standalone tooling are not
    // the application this config polices. Without these, Node-runtime
    // scripts that never declared Node globals drown real findings in
    // no-undef noise.
    '.claude/**',
    '.github/agents/**',
    '.github/hooks/**',
    '.github/skills/**',
    'node_modules/**',
    'dist/**',
    'build/**',
    'coverage/**',
    '**/*.tsbuildinfo',
    'package-lock.json',
    'app/generated/**',
    'app/lib/supabase/types.ts', // Generated database schema, not hand-maintained source.
    '.next/**',
    'out/**',
    '.vercel/**',
    '.worktrees/**',
    '.features/**',
    '.superpowers/**',
    'playwright-report/**',
    'test-results/**',
    'next-env.d.ts',
    'verify.mjs',
  ]),
]);
