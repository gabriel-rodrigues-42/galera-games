#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DATA_HOME = process.env.GALERA_DATA_HOME || path.join(os.homedir(), '.local/share/galera-games');
const PUBLISHED_ROOT = process.env.GALERA_PUBLISHED_ROOT || path.join(DATA_HOME, 'published');
const SLUG_RE = /^[a-z0-9-]+$/;
export const FLAGSHIP_SLUGS = new Set(['brasil-solarpunk-2030', 'alex']);

export function assertValidSlug(slug) {
  if (typeof slug !== 'string' || !SLUG_RE.test(slug)) {
    throw new Error(`Invalid game slug "${slug}": must match ${SLUG_RE}`);
  }
  return slug;
}

function lstatExists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

export function copyDirNoSymlinks(srcDir, destDir) {
  const rootStat = fs.lstatSync(srcDir);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new Error(`Refusing to publish non-directory or symlink root: ${srcDir}`);
  }
  fs.mkdirSync(destDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, ent.name);
    const dstPath = path.join(destDir, ent.name);
    const st = fs.lstatSync(srcPath);
    if (st.isSymbolicLink()) {
      throw new Error(`Refusing to publish symlink inside build artifact: ${srcPath}`);
    }
    if (st.isDirectory()) {
      copyDirNoSymlinks(srcPath, dstPath);
    } else if (st.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

export function atomicSwap(targetBaseDir, sourceDistDir, releaseId) {
  const releasesDir = path.join(targetBaseDir, 'releases');
  const destDir = path.join(releasesDir, releaseId);
  fs.mkdirSync(releasesDir, { recursive: true });
  fs.rmSync(destDir, { recursive: true, force: true });
  try {
    copyDirNoSymlinks(sourceDistDir, destDir);
  } catch (err) {
    fs.rmSync(destDir, { recursive: true, force: true });
    throw err;
  }

  const currentLink = path.join(targetBaseDir, 'current');
  const prevLink = path.join(targetBaseDir, 'previous');
  const tmpLink = path.join(targetBaseDir, `.current.${process.pid}.${Date.now()}`);

  if (lstatExists(currentLink)) {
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
  if (!lstatExists(prevLink)) return false;
  const prevTarget = fs.readlinkSync(prevLink);
  const tmpLink = path.join(targetBaseDir, `.rollback.${process.pid}.${Date.now()}`);
  fs.symlinkSync(prevTarget, tmpLink);
  fs.renameSync(tmpLink, currentLink);
  return true;
}

export function unpublishPreview(publishedRoot, slug) {
  assertValidSlug(slug);
  const previewDir = path.join(publishedRoot, 'preview', slug);
  if (!lstatExists(previewDir)) return false;
  fs.rmSync(previewDir, { recursive: true, force: true });
  return true;
}

export function resolveFactoryStatePath(repoRoot = ROOT) {
  if (process.env.GALERA_FACTORY_STATE_DIR) {
    return path.join(path.resolve(process.env.GALERA_FACTORY_STATE_DIR), 'state.json');
  }
  try {
    const gitCommonDir = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (gitCommonDir) {
      return path.resolve(repoRoot, gitCommonDir, 'galera-factory', 'state.json');
    }
  } catch {
    /* fallback when repoRoot is not a git worktree */
  }
  return path.join(repoRoot, '.git/galera-factory/state.json');
}

export function getApprovedLibrarySlugs(repoRoot = ROOT) {
  const approved = new Set(FLAGSHIP_SLUGS);
  const statePath = resolveFactoryStatePath(repoRoot);
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    for (const item of parsed.items ?? []) {
      if (item && item.status === 'shipped' && typeof item.slug === 'string' && SLUG_RE.test(item.slug)) {
        approved.add(item.slug);
      }
    }
  } catch {
    /* state.json absent: only flagship games are approved for `all` */
  }
  return approved;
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
    const approvedSlugs = getApprovedLibrarySlugs(ROOT);
    const gamesDir = path.join(ROOT, 'games');
    for (const ent of fs.readdirSync(gamesDir, { withFileTypes: true })) {
      if (!ent.isDirectory() || !SLUG_RE.test(ent.name)) continue;
      if (!approvedSlugs.has(ent.name)) {
        console.log(
          `Skipping unapproved WIP game "${ent.name}" during 'all' (use 'preview ${ent.name}' until Robin approves)`,
        );
        continue;
      }
      const distDir = path.join(gamesDir, ent.name, 'dist');
      if (!fs.existsSync(path.join(distDir, 'index.html'))) continue;
      const dest = atomicSwap(path.join(PUBLISHED_ROOT, 'games', ent.name), distDir, releaseId);
      unpublishPreview(PUBLISHED_ROOT, ent.name);
      console.log(`Published approved library game ${ent.name} ->`, dest);
    }
  } else if (cmd === 'game' || cmd === 'preview') {
    const slug = assertValidSlug(pos[1]);
    const srcDist = flags.source ? path.resolve(String(flags.source)) : path.join(ROOT, 'games', slug, 'dist');
    if (!fs.existsSync(path.join(srcDist, 'index.html'))) {
      throw new Error(`Missing built index.html at ${srcDist}`);
    }
    const shelfDir = cmd === 'preview' ? 'preview' : 'games';
    const dest = atomicSwap(path.join(PUBLISHED_ROOT, shelfDir, slug), srcDist, releaseId);
    if (cmd === 'game') {
      unpublishPreview(PUBLISHED_ROOT, slug);
    }
    console.log(`Published ${cmd} ${slug} ->`, dest);
  } else if (cmd === 'unpublish-preview') {
    const slug = assertValidSlug(pos[1]);
    const removed = unpublishPreview(PUBLISHED_ROOT, slug);
    console.log(removed ? `Removed preview ${slug}` : `No preview found for ${slug}`);
  } else if (cmd === 'rollback') {
    const shelf = pos[1];
    if (!['games', 'preview', 'portal', 'server'].includes(shelf)) {
      throw new Error(`Invalid rollback target shelf "${shelf}"`);
    }
    const slug = pos[2] ? assertValidSlug(pos[2]) : undefined;
    if ((shelf === 'games' || shelf === 'preview') && !slug) {
      throw new Error(`Rollback for "${shelf}" requires a valid <slug>`);
    }
    const target = slug ? path.join(PUBLISHED_ROOT, shelf, slug) : path.join(PUBLISHED_ROOT, shelf);
    const ok = rollbackTarget(target);
    if (!ok) {
      console.error('No previous release to roll back for', target);
      process.exit(1);
    }
    console.log('Rolled back ->', target);
  } else if (cmd !== 'portal' && cmd !== 'server') {
    throw new Error(
      `Unknown command "${cmd}". Expected all|portal|server|game|preview|unpublish-preview|rollback`,
    );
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
