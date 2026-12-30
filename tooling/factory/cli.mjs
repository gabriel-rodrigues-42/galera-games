#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ROBIN_THREAD_ID = '6583eb3b-b51c-4f1b-8e26-dfb84bf66a2c';
export const MAX_POLISH_CYCLES = 5;
export const MAX_INFRA_FAILURES = 3;

const SHA_RE = /^[0-9a-f]{40}$/i;
const ROOT = path.resolve(import.meta.dirname, '../..');

export function resolveRuntimeDir(cwd = ROOT, explicitDir) {
  if (explicitDir) return path.resolve(explicitDir);
  if (process.env.GALERA_FACTORY_STATE_DIR) return path.resolve(process.env.GALERA_FACTORY_STATE_DIR);
  try {
    const gitCommon = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd,
      encoding: 'utf8',
    }).trim();
    return path.resolve(cwd, gitCommon, 'galera-factory');
  } catch {
    return path.resolve(cwd, '.git/galera-factory');
  }
}

function atomicWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

export function loadState(runtimeDir) {
  const statePath = path.join(runtimeDir, 'state.json');
  const existing = readJsonSafe(statePath, null);
  if (existing && typeof existing === 'object' && Array.isArray(existing.items)) {
    return existing;
  }
  const seedPath = path.join(ROOT, 'docs/factory/backlog.json');
  const seeded = readJsonSafe(seedPath, { version: 1, items: [] });
  return {
    version: 1,
    robinThreadId: ROBIN_THREAD_ID,
    updatedAt: new Date().toISOString(),
    items: seeded.items ?? [],
  };
}

export function saveState(runtimeDir, state) {
  state.updatedAt = new Date().toISOString();
  atomicWriteJson(path.join(runtimeDir, 'state.json'), state);
}

export function acquireLock(runtimeDir, owner, ttlMinutes = 120, nowMs = Date.now()) {
  if (!owner || !owner.trim()) {
    throw new Error('owner token is required');
  }
  fs.mkdirSync(runtimeDir, { recursive: true });
  const lockPath = path.join(runtimeDir, 'lease.lock');
  const record = {
    owner,
    pid: process.pid,
    acquiredAt: new Date(nowMs).toISOString(),
    heartbeatAt: new Date(nowMs).toISOString(),
    expiresAt: nowMs + ttlMinutes * 60_000,
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, JSON.stringify(record, null, 2) + '\n');
      } finally {
        fs.closeSync(fd);
      }
      return { acquired: true, lock: record };
    } catch (err) {
      if (err && err.code !== 'EEXIST') throw err;
      const existing = readJsonSafe(lockPath, null);
      if (existing && typeof existing.expiresAt === 'number' && existing.expiresAt > nowMs) {
        return { acquired: false, reason: 'LOCKED', lock: existing };
      }
      try {
        fs.unlinkSync(lockPath);
      } catch {
        /* another process unlinked first */
      }
    }
  }
  return { acquired: false, reason: 'LOCKED', lock: readJsonSafe(lockPath, null) };
}

export function heartbeatLock(runtimeDir, owner, ttlMinutes = 120, nowMs = Date.now()) {
  const lockPath = path.join(runtimeDir, 'lease.lock');
  const existing = readJsonSafe(lockPath, null);
  if (!existing || existing.owner !== owner || existing.expiresAt <= nowMs) {
    return { ok: false, reason: 'LEASE_LOST', lock: existing };
  }
  const updated = {
    ...existing,
    heartbeatAt: new Date(nowMs).toISOString(),
    expiresAt: nowMs + ttlMinutes * 60_000,
  };
  atomicWriteJson(lockPath, updated);
  return { ok: true, lock: updated };
}

export function releaseLock(runtimeDir, owner) {
  const lockPath = path.join(runtimeDir, 'lease.lock');
  const existing = readJsonSafe(lockPath, null);
  if (!existing) return { released: false, reason: 'NOT_LOCKED' };
  if (existing.owner !== owner) {
    return { released: false, reason: 'OWNER_MISMATCH', lock: existing };
  }
  fs.unlinkSync(lockPath);
  return { released: true };
}

function getItem(state, itemId) {
  const item = state.items.find((i) => i.id === itemId);
  if (!item) throw new Error(`Unknown factory item: ${itemId}`);
  return item;
}

export function requestRobinReview(runtimeDir, itemId, payload) {
  const { candidateSha, baseSha, branch, evidencePath } = payload;
  if (!SHA_RE.test(String(candidateSha || ''))) {
    throw new Error('candidateSha must be a full 40-char git SHA');
  }
  if (!SHA_RE.test(String(baseSha || ''))) {
    throw new Error('baseSha must be a full 40-char git SHA');
  }
  if (!branch || !evidencePath) {
    throw new Error('branch and evidencePath are required');
  }
  const state = loadState(runtimeDir);
  const item = getItem(state, itemId);
  const requestId = `req-${crypto.randomBytes(12).toString('hex')}`;
  item.status = 'waiting_for_robin';
  item.stage = 'waiting_for_robin';
  item.robinRequest = {
    requestId,
    robinThreadId: ROBIN_THREAD_ID,
    candidateSha: candidateSha.toLowerCase(),
    baseSha: baseSha.toLowerCase(),
    branch,
    evidencePath,
    requestedAt: new Date().toISOString(),
  };
  delete item.robinApproval;
  saveState(runtimeDir, state);
  return item;
}

/**
 * Extracts structured Robin decision tokens from the latest authentic outbound message
 * retrieved directly via T3 `t3_thread_read(threadId: ROBIN_THREAD_ID)`.
 *
 * Security boundary note:
 * Because local CLI scripts share the OS user with builder agents, this check provides
 * strict structural, provenance-shape, and live-git SHA verification. True tamper-proof
 * cryptographic enforcement requires platform-level credential isolation (keeping
 * production CLOUDFLARE_API_TOKEN / GitHub release credentials outside builder access
 * and/or verifying an Ed25519 signature signed by a Robin-only private key).
 */
export function parseStructuredRobinApproval(text) {
  const raw = String(text ?? '');
  const pick = (label) => {
    const m = raw.match(new RegExp(`^\\s*${label}\\s*:\\s*([^\\s]+)\\s*$`, 'im'));
    return m ? m[1].trim() : null;
  };
  const verdict = pick('ROBIN_VERDICT');
  const itemId = pick('ROBIN_ITEM_ID');
  const requestId = pick('ROBIN_REQUEST_ID');
  const candidateSha = pick('ROBIN_CANDIDATE_SHA')?.toLowerCase() ?? null;
  const baseSha = pick('ROBIN_BASE_SHA')?.toLowerCase() ?? null;
  const hasBlockingKeyword = /\bROBIN_VERDICT\s*:\s*(?:REJECTED|CHANGES_REQUESTED|HOLD|BLOCKED)\b/i.test(raw);
  return { verdict, itemId, requestId, candidateSha, baseSha, hasBlockingKeyword };
}

export function verifyRobinPromotion({
  runtimeDir,
  itemId,
  candidateSha,
  baseSha,
  stage,
  liveOriginMainSha,
  liveHeadSha,
  robinThreadRead,
  robinPublicKeyPem,
}) {
  const errors = [];
  if (stage !== 'pre-merge' && stage !== 'pre-deploy') {
    errors.push('stage must be explicitly "pre-merge" or "pre-deploy"');
  }

  const candLower = String(candidateSha || '').toLowerCase();
  const baseLower = String(baseSha || '').toLowerCase();
  const originLower = String(liveOriginMainSha || '').toLowerCase();
  const headLower = String(liveHeadSha || '').toLowerCase();

  if (!SHA_RE.test(candLower)) errors.push('candidateSha must be a full 40-char git SHA');
  if (!SHA_RE.test(baseLower)) errors.push('baseSha must be a full 40-char git SHA');
  if (!SHA_RE.test(originLower)) errors.push('liveOriginMainSha must be verified from live git');
  if (!SHA_RE.test(headLower)) errors.push('liveHeadSha must be verified from live git');

  const state = loadState(runtimeDir);
  const item = getItem(state, itemId);

  if (item.status !== 'waiting_for_robin' && item.status !== 'approved_for_deploy') {
    errors.push(`Item "${itemId}" status is "${item.status}", expected "waiting_for_robin"`);
  }
  const req = item.robinRequest;
  if (!req || !req.requestId) {
    errors.push('No pending Robin review request with requestId recorded for this item');
  } else {
    if (req.candidateSha !== candLower) {
      errors.push(`candidateSha drift: requested ${req.candidateSha}, got ${candLower}`);
    }
    if (req.baseSha !== baseLower) {
      errors.push(`baseSha drift: requested ${req.baseSha}, got ${baseLower}`);
    }
  }

  // Live git checks (never bypassed):
  // - pre-merge: live origin/main MUST still equal reviewed baseSha before fast-forward merge
  // - pre-deploy: deployed HEAD MUST equal approved candidateSha
  if (stage === 'pre-merge' && originLower !== baseLower) {
    errors.push(`Pre-merge check failed: live origin/main (${originLower}) != reviewed baseSha (${baseLower})`);
  }
  if (stage === 'pre-deploy' && headLower !== candLower) {
    errors.push(`Pre-deploy check failed: live HEAD (${headLower}) != approved candidateSha (${candLower})`);
  }

  // T3 recipient-thread provenance check: inspect recipient thread items ordered by `position`
  // where `createdBy === 'agent'` and `senderThreadId === ROBIN_THREAD_ID`.
  // Note: A locally supplied JSON file still requires an independent authenticity check
  // (e.g. Ed25519 signature via GALERA_ROBIN_PUBKEY_PATH or platform-isolated publish credentials)
  // before production publication.
  if (!robinThreadRead || typeof robinThreadRead !== 'object') {
    errors.push('Missing direct T3 recipient thread read payload');
  } else {
    if (robinThreadRead.provenance !== 't3_thread_read') {
      errors.push('robinThreadRead.provenance must be "t3_thread_read"');
    }
    const items = Array.isArray(robinThreadRead.items) ? robinThreadRead.items : [];
    const outbound = items
      .filter(
        (m) =>
          m &&
          m.createdBy === 'agent' &&
          m.senderThreadId === ROBIN_THREAD_ID &&
          typeof m.messageId === 'string' &&
          m.messageId.length > 0 &&
          typeof m.position === 'number',
      )
      .sort((a, b) => a.position - b.position);
    const latest = outbound.at(-1);
    if (!latest) {
      errors.push(`No recipient-thread item with createdBy="agent" and senderThreadId="${ROBIN_THREAD_ID}" found`);
    } else {
      const parsed = parseStructuredRobinApproval(latest.text);
      if (parsed.hasBlockingKeyword || parsed.verdict?.toUpperCase() !== 'APPROVED') {
        errors.push(`Latest Robin message (${latest.messageId}) is not ROBIN_VERDICT: APPROVED`);
      }
      if (parsed.itemId !== itemId) {
        errors.push(`Robin approval itemId (${parsed.itemId}) does not match "${itemId}"`);
      }
      if (!req || parsed.requestId !== req.requestId) {
        errors.push(`Robin approval requestId (${parsed.requestId}) does not match pending "${req?.requestId}"`);
      }
      if (parsed.candidateSha !== candLower) {
        errors.push(`Robin approval candidateSha (${parsed.candidateSha}) does not match "${candLower}"`);
      }
      if (parsed.baseSha !== baseLower) {
        errors.push(`Robin approval baseSha (${parsed.baseSha}) does not match "${baseLower}"`);
      }
      // Apply the same signature policy to the CLI and recordShipped. An unusable
      // configured key must block publication, even if a caller supplies another key.
      const keyPath = process.env.GALERA_ROBIN_PUBKEY_PATH;
      if (keyPath !== undefined || robinPublicKeyPem !== undefined) {
        const sig = String(latest.signatureBase64 || '');
        try {
          const pem = keyPath === undefined ? robinPublicKeyPem : fs.readFileSync(keyPath, 'utf8');
          const key = crypto.createPublicKey(pem);
          if (key.asymmetricKeyType !== 'ed25519') {
            errors.push('Expected an Ed25519 Robin approval key');
          } else if (!sig) {
            errors.push('Cryptographic Robin signature required by policy but missing');
          } else if (!crypto.verify(null, Buffer.from(latest.text, 'utf8'), key, Buffer.from(sig, 'base64'))) {
            errors.push('Cryptographic Robin signature verification failed');
          }
        } catch {
          errors.push('Unable to load the Robin public key or verify the approval signature');
        }
      }
    }
  }

  return {
    allowed: errors.length === 0,
    itemId,
    stage,
    candidateSha: candLower,
    baseSha: baseLower,
    requestId: req?.requestId ?? null,
    errors,
  };
}

export function recordCycleResult(runtimeDir, itemId, { score, passed, reason = '' }) {
  const state = loadState(runtimeDir);
  const item = getItem(state, itemId);
  item.cycle = (item.cycle ?? 0) + 1;
  item.lastScore = score;
  item.history = item.history ?? [];
  item.history.push({
    cycle: item.cycle,
    score,
    passed,
    reason,
    at: new Date().toISOString(),
  });
  if (!passed && item.cycle >= MAX_POLISH_CYCLES) {
    item.status = 'quarantined';
    item.stage = 'needs-human';
    item.quarantineReason = reason || `Exceeded max ${MAX_POLISH_CYCLES} polish cycles`;
  }
  saveState(runtimeDir, state);
  return item;
}

export function recordInfraFailure(runtimeDir, itemId, reason) {
  const state = loadState(runtimeDir);
  const item = getItem(state, itemId);
  item.infraFailures = (item.infraFailures ?? 0) + 1;
  item.lastInfraError = reason;
  if (item.infraFailures >= MAX_INFRA_FAILURES) {
    item.status = 'quarantined';
    item.stage = 'needs-human';
    item.quarantineReason = `Exceeded max ${MAX_INFRA_FAILURES} consecutive infrastructure failures: ${reason}`;
  }
  saveState(runtimeDir, state);
  return item;
}

export function quarantineItem(runtimeDir, itemId, reason) {
  const state = loadState(runtimeDir);
  const item = getItem(state, itemId);
  item.status = 'quarantined';
  item.stage = 'needs-human';
  item.quarantineReason = reason;
  saveState(runtimeDir, state);
  return item;
}

/**
 * Re-runs full pre-deploy Robin promotion verification internally rather than trusting
 * any caller-supplied boolean flag, and requires liveSmokePassed && portalRegistered.
 */
export function recordShipped(
  runtimeDir,
  itemId,
  {
    candidateSha,
    baseSha,
    liveOriginMainSha,
    liveHeadSha,
    robinThreadRead,
    robinPublicKeyPem,
    liveUrl,
    liveSmokePassed,
    portalRegistered,
  },
) {
  const check = verifyRobinPromotion({
    runtimeDir,
    itemId,
    candidateSha,
    baseSha,
    stage: 'pre-deploy',
    liveOriginMainSha,
    liveHeadSha,
    robinThreadRead,
    robinPublicKeyPem,
  });
  if (!check.allowed) {
    throw new Error(`Refusing to mark shipped: ${check.errors.join('; ')}`);
  }
  if (!liveSmokePassed || !portalRegistered || !liveUrl) {
    throw new Error('Refusing to mark shipped until portal registration, liveUrl, and live smoke checks succeed');
  }
  const state = loadState(runtimeDir);
  const item = getItem(state, itemId);
  item.status = 'shipped';
  item.stage = 'shipped';
  item.shippedCandidateSha = check.candidateSha;
  item.shippedRequestId = check.requestId;
  item.liveUrl = liveUrl;
  item.shippedAt = new Date().toISOString();
  saveState(runtimeDir, state);
  return item;
}

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

function gitRevParse(ref, cwd = ROOT) {
  return execFileSync('git', ['rev-parse', ref], { cwd, encoding: 'utf8' }).trim();
}

function runCli() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const runtimeDir = resolveRuntimeDir(ROOT, typeof flags['state-dir'] === 'string' ? flags['state-dir'] : undefined);
  const [cmd, sub, ...rest] = pos;

  if (cmd === 'status') {
    const state = loadState(runtimeDir);
    const lock = readJsonSafe(path.join(runtimeDir, 'lease.lock'), null);
    console.log(JSON.stringify({ runtimeDir, lock, state }, null, 2));
    return;
  }

  if (cmd === 'lock' && sub === 'acquire') {
    const res = acquireLock(runtimeDir, String(flags.owner || ''), Number(flags['ttl-minutes'] || 120));
    console.log(JSON.stringify(res, null, 2));
    if (!res.acquired) process.exit(2);
    return;
  }

  if (cmd === 'lock' && sub === 'heartbeat') {
    const res = heartbeatLock(runtimeDir, String(flags.owner || ''), Number(flags['ttl-minutes'] || 120));
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exit(3);
    return;
  }

  if (cmd === 'lock' && sub === 'release') {
    const res = releaseLock(runtimeDir, String(flags.owner || ''));
    console.log(JSON.stringify(res, null, 2));
    if (!res.released) process.exit(4);
    return;
  }

  if (cmd === 'request-robin') {
    const item = requestRobinReview(runtimeDir, sub, {
      candidateSha: String(flags['candidate-sha'] || ''),
      baseSha: String(flags['base-sha'] || ''),
      branch: String(flags.branch || ''),
      evidencePath: String(flags.evidence || ''),
    });
    console.log(JSON.stringify(item, null, 2));
    return;
  }

  if (cmd === 'promote-check') {
    const readPath = String(flags['robin-thread-read'] || '');
    const robinThreadRead = readPath ? readJsonSafe(readPath, null) : null;
    const repoDir = typeof flags['repo-dir'] === 'string' ? path.resolve(flags['repo-dir']) : ROOT;

    const res = verifyRobinPromotion({
      runtimeDir,
      itemId: sub,
      candidateSha: String(flags['candidate-sha'] || ''),
      baseSha: String(flags['base-sha'] || ''),
      stage: String(flags.stage || ''),
      liveOriginMainSha: gitRevParse('origin/main', repoDir),
      liveHeadSha: gitRevParse('HEAD', repoDir),
      robinThreadRead,
    });
    console.log(JSON.stringify(res, null, 2));
    if (!res.allowed) process.exit(5);
    return;
  }

  if (cmd === 'quarantine') {
    const item = quarantineItem(runtimeDir, sub, String(flags.reason || rest.join(' ') || 'quarantined'));
    console.log(JSON.stringify(item, null, 2));
    return;
  }

  console.error(
    'Usage: cli.mjs <status|lock acquire|lock heartbeat|lock release|request-robin|promote-check|quarantine>',
  );
  process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli();
}
