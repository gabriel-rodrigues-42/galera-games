import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkContracts } from './check-contracts.mjs';
import {
  ROBIN_THREAD_ID,
  acquireLock,
  heartbeatLock,
  loadState,
  recordCycleResult,
  recordInfraFailure,
  recordShipped,
  releaseLock,
  requestRobinReview,
  saveState,
  verifyRobinPromotion,
} from './cli.mjs';

function makeTempRuntime() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galera-factory-test-'));
  const state = loadState(dir);
  state.items = [
    {
      id: 'pilot-01',
      title: 'Pilot Game 1',
      status: 'in_progress',
      stage: 'codex_audit',
      cycle: 2,
    },
  ];
  saveState(dir, state);
  return dir;
}

function makeApprovalText({ verdict = 'APPROVED', itemId, requestId, candidateSha, baseSha }) {
  return [
    `ROBIN_VERDICT: ${verdict}`,
    `ROBIN_ITEM_ID: ${itemId}`,
    `ROBIN_REQUEST_ID: ${requestId}`,
    `ROBIN_CANDIDATE_SHA: ${candidateSha}`,
    `ROBIN_BASE_SHA: ${baseSha}`,
  ].join('\n');
}

test('atomic lease lock enforces owner tokens, TTL expiry, and heartbeat validation', () => {
  const dir = makeTempRuntime();
  const t0 = 1_700_000_000_000;

  assert.equal(acquireLock(dir, 'owner-A', 60, t0).acquired, true);
  assert.equal(acquireLock(dir, 'owner-B', 60, t0 + 1000).acquired, false);
  assert.equal(heartbeatLock(dir, 'owner-B', 60, t0 + 2000).ok, false);
  assert.equal(heartbeatLock(dir, 'owner-A', 60, t0 + 2000).ok, true);
  assert.equal(releaseLock(dir, 'owner-B').released, false);
  assert.equal(releaseLock(dir, 'owner-A').released, true);

  assert.equal(acquireLock(dir, 'owner-C', 1, t0).acquired, true);
  assert.equal(acquireLock(dir, 'owner-D', 60, t0 + 120_000).acquired, true);
});

function makeReviewFixture(t) {
  const dir = makeTempRuntime();
  const original = process.env.GALERA_ROBIN_PUBKEY_PATH;
  delete process.env.GALERA_ROBIN_PUBKEY_PATH;
  t.after(() => {
    if (original === undefined) delete process.env.GALERA_ROBIN_PUBKEY_PATH;
    else process.env.GALERA_ROBIN_PUBKEY_PATH = original;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

test('Robin promotion gate enforces requestId nonce, itemId, exact structured verdict, senderThreadId, and live git SHAs', (t) => {
  const dir = makeReviewFixture(t);
  const cand = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const base = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

  const requested = requestRobinReview(dir, 'pilot-01', {
    candidateSha: cand,
    baseSha: base,
    branch: 'feat/pilot-01',
    evidencePath: 'docs/factory-logs/pilot-01/cycle-2/',
  });
  const reqId = requested.robinRequest.requestId;
  assert.match(reqId, /^req-[0-9a-f]{24}$/);

  const validText = makeApprovalText({
    itemId: 'pilot-01',
    requestId: reqId,
    candidateSha: cand,
    baseSha: base,
  });

  // Generic VERDICT: APPROVED without ROBIN_* structured binding -> blocked
  const genericVerdict = verifyRobinPromotion({
    runtimeDir: dir,
    itemId: 'pilot-01',
    candidateSha: cand,
    baseSha: base,
    stage: 'pre-merge',
    liveOriginMainSha: base,
    liveHeadSha: cand,
    robinThreadRead: {
      provenance: 't3_thread_read',
      items: [
        { createdBy: 'agent', senderThreadId: ROBIN_THREAD_ID, messageId: 'm1', position: 1, text: `VERDICT: APPROVED ${cand} ${base}` },
      ],
    },
  });
  assert.equal(genericVerdict.allowed, false);

  // Wrong requestId nonce -> blocked
  const wrongNonce = verifyRobinPromotion({
    runtimeDir: dir,
    itemId: 'pilot-01',
    candidateSha: cand,
    baseSha: base,
    stage: 'pre-merge',
    liveOriginMainSha: base,
    liveHeadSha: cand,
    robinThreadRead: {
      provenance: 't3_thread_read',
      items: [
        {
          createdBy: 'agent',
          senderThreadId: ROBIN_THREAD_ID,
          messageId: 'm2',
          position: 2,
          text: makeApprovalText({ itemId: 'pilot-01', requestId: 'req-wrong', candidateSha: cand, baseSha: base }),
        },
      ],
    },
  });
  assert.equal(wrongNonce.allowed, false);

  // Pre-merge blocks if origin/main moved
  const movedMain = verifyRobinPromotion({
    runtimeDir: dir,
    itemId: 'pilot-01',
    candidateSha: cand,
    baseSha: base,
    stage: 'pre-merge',
    liveOriginMainSha: 'cccccccccccccccccccccccccccccccccccccccc',
    liveHeadSha: cand,
    robinThreadRead: {
      provenance: 't3_thread_read',
      items: [{ createdBy: 'agent', senderThreadId: ROBIN_THREAD_ID, messageId: 'm3', position: 3, text: validText }],
    },
  });
  assert.equal(movedMain.allowed, false);

  // Pre-deploy blocks if HEAD != candidateSha
  const wrongHead = verifyRobinPromotion({
    runtimeDir: dir,
    itemId: 'pilot-01',
    candidateSha: cand,
    baseSha: base,
    stage: 'pre-deploy',
    liveOriginMainSha: cand,
    liveHeadSha: base,
    robinThreadRead: {
      provenance: 't3_thread_read',
      items: [{ createdBy: 'agent', senderThreadId: ROBIN_THREAD_ID, messageId: 'm3', position: 3, text: validText }],
    },
  });
  assert.equal(wrongHead.allowed, false);

  // Ed25519 signature verification when configured + ordering by position
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const sig = crypto.sign(null, Buffer.from(validText, 'utf8'), privateKey).toString('base64');

  const validRead = {
    provenance: 't3_thread_read',
    items: [
      { createdBy: 'agent', senderThreadId: ROBIN_THREAD_ID, messageId: 'm4', position: 10, text: validText, signatureBase64: sig },
      { createdBy: 'agent', senderThreadId: ROBIN_THREAD_ID, messageId: 'm0', position: 2, text: 'ROBIN_VERDICT: HOLD' },
    ],
  };

  assert.equal(
    verifyRobinPromotion({
      runtimeDir: dir,
      itemId: 'pilot-01',
      candidateSha: cand,
      baseSha: base,
      stage: 'pre-merge',
      liveOriginMainSha: base,
      liveHeadSha: cand,
      robinThreadRead: validRead,
      robinPublicKeyPem: pubPem,
    }).allowed,
    true,
  );

  // recordShipped re-verifies internally and refuses without portal registration + live smoke
  assert.throws(() =>
    recordShipped(dir, 'pilot-01', {
      candidateSha: cand,
      baseSha: base,
      liveOriginMainSha: cand,
      liveHeadSha: cand,
      robinThreadRead: validRead,
      robinPublicKeyPem: pubPem,
      liveUrl: 'https://galera.workers.dev',
      liveSmokePassed: true,
      portalRegistered: false,
    }),
  );

  const shipped = recordShipped(dir, 'pilot-01', {
    candidateSha: cand,
    baseSha: base,
    liveOriginMainSha: cand,
    liveHeadSha: cand,
    robinThreadRead: validRead,
    robinPublicKeyPem: pubPem,
    liveUrl: 'https://galera.workers.dev',
    liveSmokePassed: true,
    portalRegistered: true,
  });
  assert.equal(shipped.status, 'shipped');
  assert.equal(shipped.shippedRequestId, reqId);
});

test('a configured Robin key cannot silently fall back to unsigned promotion', (t) => {
  const dir = makeReviewFixture(t);
  const itemId = 'pilot-01';
  const candidateSha = 'a'.repeat(40);
  const baseSha = 'b'.repeat(40);
  const { robinRequest } = requestRobinReview(dir, itemId, {
    candidateSha,
    baseSha,
    branch: 'feat/pilot-01',
    evidencePath: 'evidence',
  });
  const text = makeApprovalText({ itemId, requestId: robinRequest.requestId, candidateSha, baseSha });
  const item = { createdBy: 'agent', senderThreadId: ROBIN_THREAD_ID, messageId: 'm1', position: 1, text };
  const verify = () =>
    verifyRobinPromotion({
      runtimeDir: dir,
      itemId,
      candidateSha,
      baseSha,
      stage: 'pre-merge',
      liveOriginMainSha: baseSha,
      liveHeadSha: candidateSha,
      robinThreadRead: { provenance: 't3_thread_read', items: [item] },
    });

  const file = path.join(dir, 'robin.pem');
  for (const value of ['', file]) {
    process.env.GALERA_ROBIN_PUBKEY_PATH = value;
    assert.equal(verify().allowed, false);
  }
  for (const value of ['   ', 'invalid']) {
    fs.writeFileSync(file, value);
    assert.equal(verify().allowed, false);
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(file, publicKey.export({ type: 'spki', format: 'pem' }));
  assert.equal(verify().allowed, false);
  item.signatureBase64 = crypto.sign(null, Buffer.from(text), privateKey).toString('base64');
  assert.equal(verify().allowed, true);
});

test('circuit breakers quarantine on 5th failed polish cycle or 3rd infra failure', () => {
  const dir1 = makeTempRuntime();
  let item = loadState(dir1).items[0];
  item.cycle = 0;
  saveState(dir1, { ...loadState(dir1), items: [item] });

  for (let i = 0; i < 4; i++) {
    item = recordCycleResult(dir1, 'pilot-01', { score: 82, passed: false, reason: 'needs polish' });
    assert.notEqual(item.status, 'quarantined');
  }
  item = recordCycleResult(dir1, 'pilot-01', { score: 84, passed: false, reason: 'still below 90' });
  assert.equal(item.status, 'quarantined');

  const dir2 = makeTempRuntime();
  recordInfraFailure(dir2, 'pilot-01', 'timeout 1');
  recordInfraFailure(dir2, 'pilot-01', 'timeout 2');
  assert.equal(recordInfraFailure(dir2, 'pilot-01', 'timeout 3').status, 'quarantined');
});

import { assertValidSlug, atomicSwap, getApprovedLibrarySlugs, rollbackTarget, unpublishPreview } from './publish-local.mjs';

test('publish-local validates slugs, handles broken symlinks via lstatSync, and restricts approved library slugs', () => {
  assert.equal(assertValidSlug('pilot-01'), 'pilot-01');
  assert.throws(() => assertValidSlug('../escape'));
  assert.throws(() => assertValidSlug('Bad_Slug'));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galera-publish-test-'));
  const src1 = path.join(tmp, 'dist1');
  const src2 = path.join(tmp, 'dist2');
  fs.mkdirSync(src1, { recursive: true });
  fs.mkdirSync(src2, { recursive: true });
  fs.writeFileSync(path.join(src1, 'index.html'), 'v1');
  fs.writeFileSync(path.join(src2, 'index.html'), 'v2');

  const target = path.join(tmp, 'pub/games/pilot-01');
  atomicSwap(target, src1, 'r1');
  atomicSwap(target, src2, 'r2');
  assert.equal(fs.readFileSync(path.join(target, 'current/index.html'), 'utf8'), 'v2');

  // Break the current symlink target and confirm rollbackTarget still works via lstatSync
  fs.rmSync(path.join(target, 'releases/r2'), { recursive: true, force: true });
  assert.equal(rollbackTarget(target), true);
  assert.equal(fs.readFileSync(path.join(target, 'current/index.html'), 'utf8'), 'v1');

  // Preview cleanup
  const previewTarget = path.join(tmp, 'pub/preview/pilot-01');
  atomicSwap(previewTarget, src1, 'p1');
  assert.equal(unpublishPreview(path.join(tmp, 'pub'), 'pilot-01'), true);
  assert.equal(fs.existsSync(previewTarget), false);

  // Approved library slugs exclude unshipped WIP games
  const approved = getApprovedLibrarySlugs(tmp);
  assert.equal(approved.has('alex'), true);
  assert.equal(approved.has('brasil-solarpunk-2030'), true);
  assert.equal(approved.has('unapproved-wip'), false);

  // Symlinks inside candidate dist directories are strictly rejected
  const badDist = path.join(tmp, 'dist-symlink');
  fs.mkdirSync(badDist, { recursive: true });
  fs.writeFileSync(path.join(badDist, 'index.html'), 'hi');
  fs.symlinkSync('/etc/passwd', path.join(badDist, 'leak.txt'));
  assert.throws(() => atomicSwap(path.join(tmp, 'pub/games/bad-game'), badDist, 'r1'), /symlink/i);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('games, apps, runtime packages and shared config require the same seven nonempty scripts', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'galera-contracts-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const scripts = {
    dev: 'watch',
    build: 'build',
    typecheck: 'tsc',
    lint: 'lint',
    'format:check': 'fmt',
    test: 'test',
    smoke: 'smoke',
  };
  const write = (dir, overrides = {}) => {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    const name = '@galera/' + path.basename(dir);
    fs.writeFileSync(
      path.join(root, dir, 'package.json'),
      JSON.stringify({ name, scripts: { ...scripts, ...overrides } }),
    );
  };
  write('games/pilot', { smoke: ' ' });
  write('apps/portal', { dev: '' });
  write('packages/input', { dev: undefined, smoke: undefined });
  write('packages/config', { typecheck: null });
  const errors = checkContracts(root);
  assert.equal(errors.length, 5);
  assert.ok(errors.some((e) => e.includes('games/pilot') && e.includes('"smoke"')));
  assert.ok(errors.some((e) => e.includes('apps/portal') && e.includes('"dev"')));
  assert.ok(errors.some((e) => e.includes('packages/config') && e.includes('"typecheck"')));
  for (const dir of ['games/pilot', 'apps/portal', 'packages/input', 'packages/config']) write(dir);
  assert.deepEqual(checkContracts(root), []);
});
