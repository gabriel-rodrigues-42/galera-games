import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

/**
 * Shared ESLint 10 flat config factory for Galera Games workspaces.
 * @param {{ react?: boolean; ignores?: string[]; rules?: Record<string, unknown> }} [opts]
 */
export function createEslintConfig(opts = {}) {
  const { react = true, ignores = [], rules = {} } = opts;
  return tseslint.config(
    {
      ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'playtest-out/**', ...ignores],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      files: ['**/*.{ts,tsx,js,mjs,cjs}'],
      languageOptions: {
        ecmaVersion: 2023,
        globals: {
          ...globals.browser,
          ...globals.node,
        },
      },
      plugins: react ? { 'react-hooks': reactHooks } : {},
      rules: {
        ...(react ? reactHooks.configs.recommended.rules : {}),
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/no-explicit-any': 'warn',
        'no-empty': ['error', { allowEmptyCatch: true }],
        ...rules,
      },
    },
    prettier,
  );
}

export default createEslintConfig();
