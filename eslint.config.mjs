import { createEslintConfig } from './packages/config/eslint.base.mjs';

export default createEslintConfig({
  react: true,
  ignores: ['games/**', 'apps/**', 'docs/**'],
});
