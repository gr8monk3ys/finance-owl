import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    // Allow `any` in test files — mocks inherently require flexible typing
    files: [
      '**/*.spec.ts',
      '**/*.test.ts',
      '**/*.spec.tsx',
      '**/*.test.tsx',
      '**/test/**',
      '**/e2e/**',
    ],
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    files: ['packages/mobile/**/*.{ts,tsx}'],
    ignores: ['packages/mobile/src/utils/theme.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^(#[0-9a-fA-F]{3,8}|rgba?\\(.*)$/]',
          message:
            'Use a palette token from src/utils/theme.ts (useColors() or the makeStyles callback) instead of a raw color.',
        },
        {
          selector:
            "CallExpression[callee.object.name='StyleSheet'][callee.property.name='create']",
          message:
            'Use makeStyles() from src/utils/theme.ts so styles follow the light/dark palette.',
        },
      ],
    },
  },
  {
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/.vercel/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/.svelte-kit/**',
      '**/node_modules/**',
      '**/drizzle/**',
      '**/*.config.ts',
      '**/*.config.mjs',
      '**/*.config.js',
    ],
  },
);
