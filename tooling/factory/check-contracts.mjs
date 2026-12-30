#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');

const REQUIRED_GAME_SCRIPTS = ['dev', 'build', 'typecheck', 'lint', 'format:check', 'test', 'smoke'];
const REQUIRED_PACKAGE_SCRIPTS = ['build', 'typecheck', 'lint', 'format:check', 'test'];

const failures = [];

function checkDir(parentRel, requiredScripts, skipNames = new Set()) {
  const parent = path.join(ROOT, parentRel);
  if (!fs.existsSync(parent)) return;
  for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pkgPath = path.join(parent, entry.name, 'package.json');
    if (!fs.existsSync(pkgPath)) {
      failures.push(`${parentRel}/${entry.name}: missing package.json`);
      continue;
    }
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (skipNames.has(pkg.name)) continue;
    const scripts = pkg.scripts ?? {};
    for (const s of requiredScripts) {
      if (typeof scripts[s] !== 'string' || !scripts[s].trim()) {
        failures.push(`${parentRel}/${entry.name} (${pkg.name}): missing mandatory script "${s}"`);
      }
    }
  }
}

checkDir('games', REQUIRED_GAME_SCRIPTS);
checkDir('apps', REQUIRED_GAME_SCRIPTS);
checkDir('packages', REQUIRED_PACKAGE_SCRIPTS, new Set(['@galera/config']));

if (failures.length > 0) {
  console.error('Monorepo script contract check FAILED:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log('All monorepo workspace script contracts verified.');
