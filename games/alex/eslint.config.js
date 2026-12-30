import { createEslintConfig } from '@galera/config/eslint';

export default createEslintConfig({
  react: true,
  ignores: ['public/sw.js'],
  rules: {
    // React Three Fiber requires mutating Three.js objects/refs inside useFrame/useLayoutEffect;
    // keep core rules-of-hooks and exhaustive-deps strictly enforced.
    'react-hooks/immutability': 'off',
    'react-hooks/refs': 'off',
    'react-hooks/set-state-in-effect': 'off',
  },
});
