import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(new URL('../apps/web/package.json', import.meta.url));
const ts = require('typescript');
const output = ts.transpileModule(readFileSync(new URL('../apps/web/lib/photobooth/captureCoordinator.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exports = {}; new Function('exports', output)(exports);
const { CaptureCoordinator } = exports;
const { isTerminalUrl, authorizeExit } = require('../kiosk-ui/electron/terminal-policy.cjs');

test('double taps run exactly one camera operation; finishing waits for it', async () => {
  const capture = new CaptureCoordinator(); let release; let count = 0; let complete = false;
  const wait = new Promise(resolve => { release = resolve; });
  const first = capture.run(async () => { count++; await wait; });
  const second = capture.run(async () => { count++; });
  const close = capture.close().then(() => { complete = true; });
  await Promise.resolve(); assert.equal(count, 1); assert.equal(capture.busy, true); assert.equal(complete, false);
  release(); await Promise.all([first, second, close]); assert.equal(complete, true);
  await capture.run(async () => { count++; }); assert.equal(count, 1, 'closed capture rejects new work');
});
test('cancel/new session invalidates a delayed old shot without unlocking the new shot', async () => {
  const capture = new CaptureCoordinator(); let finishOld; let finishNew; const commits = [];
  const old = capture.run(async current => { await new Promise(resolve => { finishOld = resolve; }); if (current()) commits.push('old'); });
  await Promise.resolve(); capture.reset();
  const fresh = capture.run(async current => { await new Promise(resolve => { finishNew = resolve; }); if (current()) commits.push('new'); });
  await Promise.resolve(); finishOld(); await old; assert.equal(capture.busy, true); assert.deepEqual(commits, []);
  finishNew(); await fresh; assert.deepEqual(commits, ['new']);
});
test('failed capture releases its lock for retry', async () => {
  const capture = new CaptureCoordinator(); await assert.rejects(capture.run(async () => { throw new Error('fixture'); }));
  assert.equal(capture.busy, false); let retried = false; await capture.run(async () => { retried = true; }); assert.equal(retried, true);
});
test('native terminal rejects other paths, origins and malformed URLs', () => {
  const target = 'http://localhost:3000/photobooth';
  assert.equal(isTerminalUrl(target + '?lang=id', target), true);
  for (const path of ['http://localhost:3000/', 'http://localhost:3000/help', 'https://evil.invalid/photobooth', 'invalid']) assert.equal(isTerminalUrl(path, target), false);
});
test('native exit requires an explicit server authorization and fails closed', async () => {
  const credentials = { email: 'fixture@example.invalid', password: 'disposable-test-password' };
  for (const [ok, authorized] of [[false,true], [true,false], [true,undefined]]) assert.equal(await authorizeExit(credentials, 'http://localhost:3000/photobooth', async () => ({ok,json:async()=>({authorized})})), false);
  assert.equal(await authorizeExit(credentials, 'http://localhost:3000/photobooth', async (url, args) => {
    assert.equal(url.pathname, '/api/booth/terminal/authorize-exit'); assert.equal(args.method, 'POST');
    return { ok:true, json:async()=>({authorized:true}) };
  }), true);
  await assert.rejects(authorizeExit(credentials, 'http://localhost:3000/photobooth', async () => { throw new Error('offline'); }));
});

test('upload enqueue does not claim success before a transaction that later aborts', async () => {
  const code = ts.transpileModule(readFileSync(new URL('../apps/web/lib/photobooth/boothUploadQueue.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const previous = globalThis.window;
  const db = { close() {}, transaction() {
    const transaction = { objectStore: () => ({ put: () => {
      const request = {};
      setTimeout(() => { request.onsuccess?.(); setTimeout(() => transaction.onabort?.(), 5); }, 0);
      return request;
    } }) };
    return transaction;
  } };
  globalThis.window = { addEventListener() {}, indexedDB: { open: () => {
    const request = {}; setTimeout(() => request.onsuccess?.({ target: { result: db } }), 0); return request;
  } } };
  try {
    const queue = {}; new Function('exports','require',code)(queue, () => ({ finalizeBoothSession: async () => ({}) }));
    assert.equal(await queue.enqueueUploadJob({sessionId:'fixture',claimToken:'fixture-only',claimUrl:'/fixture',payload:{}}), null);
  } finally { globalThis.window = previous; }
});
