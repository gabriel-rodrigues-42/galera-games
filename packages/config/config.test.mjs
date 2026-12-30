import assert from 'node:assert/strict';
import test from 'node:test';
import { ESLint } from 'eslint';
import ts from 'typescript';
import { createEslintConfig } from '@galera/config/eslint';

test('React projects inherit strict TypeScript options and use the React JSX transform', () => {
  const config = ts.getParsedCommandLineOfConfigFile(
    'tsconfig.react.json',
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (error) => assert.fail(error.messageText),
      // This package ships presets without its own React application.
      readDirectory: () => ['example.tsx'],
    },
  );
  assert.deepEqual(config.errors, []);
  assert.equal(config.options.strict, true);
  assert.equal(config.options.jsx, ts.JsxEmit.ReactJSX);
  assert.equal(config.options.noEmit, true);
});

test('the shared lint preset catches unused TypeScript variables without React', async () => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: createEslintConfig({ react: false }),
  });
  const [result] = await eslint.lintText('const unused: number = 1;', { filePath: 'example.ts' });
  assert.ok(
    result.messages.some((m) => m.ruleId === '@typescript-eslint/no-unused-vars' && m.severity === 2),
  );
});
