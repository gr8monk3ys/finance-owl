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
    files: ['packages/backend/src/**/*.ts'],
    ignores: ['packages/backend/src/modules/bank-sync/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'plaid',
              message:
                'Plaid is reached only through the aggregator seam in modules/bank-sync (BankAggregatorProvider / PlaidProvider). Inject AggregatorFactory or BankSyncService instead of building a second Plaid client.',
            },
          ],
        },
      ],
    },
  },
  {
    // Specs assert behaviour against a real database (src/testing/test-database.ts),
    // not against a scripted Drizzle query builder.
    files: ['packages/backend/**/*.spec.ts', 'packages/backend/test/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: ":matches(FunctionDeclaration, VariableDeclarator)[id.name='mockQuery']",
          message:
            'Do not hand-roll a Drizzle query-builder mock. Write a *.integration.spec.ts that uses createTestDatabase()/fixtures() from src/testing/test-database.ts, or move the logic into a pure function and test that directly.',
        },
        {
          selector: "AssignmentExpression[left.type='MemberExpression'][left.property.name='then']",
          message:
            'Do not fake a thenable query chain. Write a *.integration.spec.ts that uses createTestDatabase()/fixtures() from src/testing/test-database.ts, or move the logic into a pure function and test that directly.',
        },
      ],
    },
  },
  {
    // Baseline for #172: specs that still script the query builder and have not been
    // migrated yet. Remove each entry when its module moves to a *.integration.spec.ts;
    // do not add new ones.
    files: [
      'packages/backend/src/modules/account-deletion/account-deletion.service.spec.ts',
      'packages/backend/src/modules/accounts/accounts.service.spec.ts',
      'packages/backend/src/modules/bank-sync/bank-sync.service.spec.ts',
      'packages/backend/src/modules/bank-sync/plaid-sync.service.spec.ts',
      'packages/backend/src/modules/billing/billing.service.spec.ts',
      'packages/backend/src/modules/categories/auto-categorization.service.spec.ts',
      'packages/backend/src/modules/categories/laya-categorizer.service.spec.ts',
      'packages/backend/src/modules/households/households.service.spec.ts',
      'packages/backend/src/modules/import/import.service.spec.ts',
      'packages/backend/src/modules/notifications/notifications.service.spec.ts',
      'packages/backend/src/modules/notifications/notification-trigger.service.spec.ts',
      'packages/backend/src/modules/savings-goals/savings-goals.service.spec.ts',
      'packages/backend/src/modules/transactions/transaction-split.service.spec.ts',
      'packages/backend/src/modules/transactions/transactions.service.spec.ts',
      'packages/backend/test/e2e/setup.ts',
    ],
    rules: {
      'no-restricted-syntax': 'off',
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
