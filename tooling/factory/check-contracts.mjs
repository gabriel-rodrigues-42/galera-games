#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIRED_SCRIPTS = ['dev', 'build', 'typecheck', 'lint', 'format:check', 'test', 'smoke'];

export function checkContracts(root) {
  const failures = [];
  for (const parent of ['games', 'apps', 'packages']) {
    const dir = path.join(root, parent);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const workspace = parent + '/' + entry.name;
      const manifest = path.join(root, workspace, 'package.json');
      if (!fs.existsSync(manifest)) {
        failures.push(workspace + ': missing package.json');
        continue;
      }
      const { name, scripts } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      for (const script of REQUIRED_SCRIPTS) {
        const command = scripts?.[script];
        if (typeof command !== 'string' || !command.trim()) {
          failures.push(`${workspace} (${name}): missing mandatory script "${script}"`);
        }
      }
    }
  }
  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const failures = checkContracts(path.resolve(import.meta.dirname, '../..'));
  if (failures.length) {
    console.error('Monorepo script contract check FAILED:');
    for (const failure of failures) console.error('  - ' + failure);
    process.exitCode = 1;
  } else {
    console.log('All monorepo workspace script contracts verified.');
  }
}
