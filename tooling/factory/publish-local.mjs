#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DATA_HOME = process.env.GALERA_DATA_HOME || path.join(os.homedir(), '.local/share/galera-games');
const PUBLISHED_ROOT = process.env.GALERA_PUBLISHED_ROOT || path.join(DATA_HOME, 'published');

function atomicSwap(targetBaseDir, sourceDistDir, releaseId) {
  const releasesDir = path.join(targetBaseDir, 'releases');
  const destDir = path.join(releasesDir, releaseId);
  fs.mkdirSync(releasesDir, { recursive: true });
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.cpSync(sourceDistDir, destDir, { recursive: true });

  const currentLink = path.join(targetBaseDir, 'current');
  const prevLink = path.join(targetBaseDir, 'previous');
  const tmpLink = path.join(targetBaseDir, `.current.${process.pid}.${Date.now()}`);

  if (fs.existsSync(currentLink)) {
    const oldTarget = fs.readlinkSync(currentLink);
    const tmpPrev = path.join(targetBaseDir, `.previous.${process.pid}.${Date.now()}`);
    fs.symlinkSync(oldTarget, tmpPrev);
    fs.renameSync(tmpPrev, prevLink);
  }

  fs.symlinkSync(destDir, tmpLink);
  fs.renameSync(tmpLink, currentLink);
  return destDir;
}

export function rollbackTarget(targetBaseDir) {
  const prevLink = path.join(targetBaseDir, 'previous');
  const currentLink = path.join(targetBaseDir, 'current');
  if (!fs.existsSync(prevLink)) return false;
  const prevTarget = fs.readlinkSync(prevLink);
  const tmpLink = path.join(targetBaseDir, `.rollback.${process.pid}.${Date.now()}`);
  fs.symlinkSync(prevTarget, tmpLink);
  fs.renameSync(tmpLink, currentLink);
  return true;
}

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) flags[k] = true;
      else {
        flags[k] = next;
        i++;
      }
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const cmd = pos[0] || 'all';
  const releaseId = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;

  if (cmd === 'all' || cmd === 'portal') {
    const portalDist = path.join(ROOT, 'apps/portal/dist');
    if (!fs.existsSync(path.join(portalDist, 'index.html'))) {
      throw new Error('apps/portal/dist missing — run pnpm --filter @galera/portal run build first');
    }
    const dest = atomicSwap(path.join(PUBLISHED_ROOT, 'portal'), portalDist, releaseId);
    console.log('Published portal ->', dest);
  }

  if (cmd === 'all' || cmd === 'server') {
    const serverDist = path.join(ROOT, 'apps/server/dist');
    if (!fs.existsSync(path.join(serverDist, 'index.js'))) {
      throw new Error('apps/server/dist missing — run pnpm --filter @galera/server run build first');
    }
    const dest = atomicSwap(path.join(PUBLISHED_ROOT, 'server'), serverDist, releaseId);
    console.log('Published server ->', dest);
  }

  if (cmd === 'all') {
    const gamesDir = path.join(ROOT, 'games');
    for (const ent of fs.readdirSync(gamesDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const distDir = path.join(gamesDir, ent.name, 'dist');
      if (!fs.existsSync(path.join(distDir, 'index.html'))) continue;
      const dest = atomicSwap(path.join(PUBLISHED_ROOT, 'games', ent.name), distDir, releaseId);
      console.log(`Published library game ${ent.name} ->`, dest);
    }
  } else if (cmd === 'game' || cmd === 'preview') {
    const slug = pos[1];
    if (!slug) throw new Error(`Usage: publish-local.mjs ${cmd} <slug> [--source <distDir>]`);
    const srcDist = flags.source ? path.resolve(String(flags.source)) : path.join(ROOT, 'games', slug, 'dist');
    if (!fs.existsSync(path.join(srcDist, 'index.html'))) {
      throw new Error(`Missing built index.html at ${srcDist}`);
    }
    const shelfDir = cmd === 'preview' ? 'preview' : 'games';
    const dest = atomicSwap(path.join(PUBLISHED_ROOT, shelfDir, slug), srcDist, releaseId);
    console.log(`Published ${cmd} ${slug} ->`, dest);
  } else if (cmd === 'rollback') {
    const shelf = pos[1]; // games | preview | portal | server
    const slug = pos[2];
    const target = slug ? path.join(PUBLISHED_ROOT, shelf, slug) : path.join(PUBLISHED_ROOT, shelf);
    const ok = rollbackTarget(target);
    if (!ok) {
      console.error('No previous release to roll back for', target);
      process.exit(1);
    }
    console.log('Rolled back ->', target);
  }

  if (flags.restart) {
    try {
      execFileSync('systemctl', ['--user', 'restart', 'galera-games.service'], { stdio: 'inherit' });
      console.log('Restarted galera-games.service');
    } catch {
      console.warn('Note: galera-games.service not installed/running yet.');
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
