import assert from 'node:assert/strict';
import eslint from '@galera/config/eslint';
import prettier from '@galera/config/prettier';
import base from '@galera/config/tsconfig.base.json' with { type: 'json' };
import react from '@galera/config/tsconfig.react.json' with { type: 'json' };

assert.ok(Array.isArray(eslint) && eslint.length > 0);
assert.equal(typeof prettier.printWidth, 'number');
assert.equal(base.compilerOptions.strict, true);
assert.equal(react.compilerOptions.jsx, 'react-jsx');
