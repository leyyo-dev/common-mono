import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import jsdoc from 'eslint-plugin-jsdoc';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      '**/dist/',
      '**/coverage/',
      // Commands copied verbatim from the shared rules; never linted or edited.
      'commands/',
      '**/src/assets/',
      '**/node_modules/',
      // Legacy Leyyo code: reference only, not linted until moved to the new structure.
      'components/',
      'look/',
      'projects/',
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      // Rules that need type information use the nearest tsconfig.json.
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Type imports with `import type`; together with verbatimModuleSyntax this keeps the output explicit.
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      // Catches missing cases in switches over unions and enums.
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      // In a decorator-based platform, empty classes that carry decorators (e.g. @Injectable) are legitimate.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
  {
    // Public API documentation: every exported declaration of library and app sources needs JSDoc.
    files: ['workspaces/*/src/**/*.ts'],
    ...jsdoc.configs['flat/recommended-typescript-error'],
    rules: {
      ...jsdoc.configs['flat/recommended-typescript-error'].rules,
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: true,
          require: {
            FunctionDeclaration: true,
            ClassDeclaration: true,
            MethodDefinition: true,
            ArrowFunctionExpression: true,
          },
          contexts: [
            'TSInterfaceDeclaration',
            'TSTypeAliasDeclaration',
            'TSEnumDeclaration',
            'ExportNamedDeclaration > VariableDeclaration',
          ],
          checkConstructors: false,
        },
      ],
      // Types come from TypeScript; @param/@returns are written only where they add information.
      'jsdoc/require-param': 'off',
      'jsdoc/require-returns': 'off',
    },
  },
  {
    // leyyo/core runs in Node and in browsers; Node-only code goes to leyyo/node.
    files: ['workspaces/core/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['node:*'], message: 'leyyo/core also runs in browsers; use leyyo/node.' },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...['process', 'Buffer', 'require', '__dirname', '__filename'].map((name) => ({
          name,
          message: 'leyyo/core also runs in browsers; use leyyo/node.',
        })),
      ],
    },
  },
  {
    // The HTTP contract is shared with clients in browsers; the server is a subpath of its own.
    files: ['workspaces/http/src/index.ts', 'workspaces/http/src/contract/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['node:*'], message: 'The HTTP contract also runs in browsers.' },
            {
              group: ['@leyyo/node', '**/server/**'],
              message: 'The contract never imports the server.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...['process', 'Buffer', 'require', '__dirname', '__filename'].map((name) => ({
          name,
          message: 'The HTTP contract also runs in browsers.',
        })),
      ],
    },
  },
  {
    files: ['**/test/**/*.ts'],
    ...vitest.configs.recommended,
  },
  {
    // Every describe/it/test title starts with its id, e.g. `[1.4]` or `[1.4.2]`.
    files: ['**/test/**/*.ts'],
    rules: {
      // The second argument is the message shown on failure.
      'vitest/valid-expect': ['error', { maxArgs: 2 }],
      'vitest/valid-title': [
        'error',
        {
          mustMatch: {
            describe: ['^\\[\\d+(\\.\\d+)*\\] ', 'Start the title with its id, e.g. [1.4]'],
            it: ['^\\[\\d+(\\.\\d+)+\\] ', 'Start the title with its id, e.g. [1.4.2]'],
            test: ['^\\[\\d+(\\.\\d+)+\\] ', 'Start the title with its id, e.g. [1.4.2]'],
          },
        },
      ],
    },
  },
  {
    // Config files work with loosely typed external libraries.
    files: ['**/*.config.ts', 'vitest.shared.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },
  prettier,
);
