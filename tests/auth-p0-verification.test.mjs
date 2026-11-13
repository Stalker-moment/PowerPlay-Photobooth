import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.ALLOW_DEMO_AUTH = 'true';

const { default: authRouter } = await import('../apps/api/dist/routes/auth.js');
const { prisma } = await import('../apps/api/dist/prisma.js');
const { JWT_SECRET } = await import('../apps/api/dist/config.js');

const app = express();
app.use(express.json());
app.use('/api/auth', authRouter);

const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}/api/auth`;

test.after(async () => {
  server.close();
  await prisma.$disconnect();
});

// Disposable test fixtures
const suffix = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
const testUser = {
  name: `P0 Verification User ${suffix}`,
  email: `p0_${suffix}@verification.test.local`,
  password: 'SecurePassword123!',
};

let userToken = '';
let userId = '';

test('1. Registration initializes isEmailVerified to false', async () => {
  const res = await fetch(`${BASE}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(testUser),
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.ok(data.token);
  assert.equal(data.user.email, testUser.email);
  assert.equal(data.user.isEmailVerified, false);
  userToken = data.token;
  userId = data.user.id;
});

test('2. Verification request non-disclosure: unknown email returns 200 without leaking existence', async () => {
  const res = await fetch(`${BASE}/send-verification`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `nonexistent_${suffix}@nowhere.invalid` }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.debugToken, undefined, 'No token returned for nonexistent user');
});

let verificationToken = '';

test('3. Verification request for registered user issues expiring single-use token', async () => {
  const res = await fetch(`${BASE}/send-verification`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({ email: testUser.email }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.ok(data.debugToken, 'Test token exposed in test environment');
  verificationToken = data.debugToken;
});

test('4. Verification with invalid/malformed token is rejected with 400', async () => {
  const res = await fetch(`${BASE}/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'bogus_verification_token_xyz' }),
  });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.match(data.error, /invalid or expired/i);
});

test('5. Legitimate email verification updates isEmailVerified to true', async () => {
  const res = await fetch(`${BASE}/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: verificationToken }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.user.isEmailVerified, true);

  // Check DB directly
  const dbUser = await prisma.user.findUnique({ where: { id: userId } });
  assert.equal(dbUser.isEmailVerified, true);
});

test('6. Replay protection: Re-using the same verification token is rejected with 400', async () => {
  const res = await fetch(`${BASE}/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: verificationToken }),
  });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.match(data.error, /already been used/i);
});

let resetToken = '';

test('7. Password recovery request issues token', async () => {
  const res = await fetch(`${BASE}/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testUser.email }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.ok(data.debugToken);
  resetToken = data.debugToken;
});

test('8. Concurrent recovery race condition test: 10 parallel reset requests with same token -> exactly 1 succeeds', async () => {
  const newPassword = 'ConcurrentPassword999!';

  // Fire 10 simultaneous requests
  const promises = Array.from({ length: 10 }, () =>
    fetch(`${BASE}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetToken, newPassword }),
    })
  );

  const responses = await Promise.all(promises);
  const statuses = responses.map((r) => r.status);

  const successCount = statuses.filter((s) => s === 200).length;
  const failureCount = statuses.filter((s) => s === 400).length;

  assert.equal(successCount, 1, `Exactly one reset request must succeed under concurrency, got ${successCount}`);
  assert.equal(failureCount, 9, `All other 9 concurrent requests must be rejected with 400, got ${failureCount}`);
});

test('9. Prior session tokens are revoked after password reset (tokenVersion incremented)', async () => {
  // Using userToken from step 1
  const res = await fetch(`${BASE}/me`, {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  assert.equal(res.status, 401, 'Prior token must be rejected because tokenVersion incremented');
  const data = await res.json();
  assert.match(data.error, /invalidated/i);
});

test('10. New login works with new password and logout-all invalidates session immediately', async () => {
  const loginRes = await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testUser.email, password: 'ConcurrentPassword999!' }),
  });
  assert.equal(loginRes.status, 200);
  const loginData = await loginRes.json();
  assert.ok(loginData.token);
  const currentToken = loginData.token;

  // Me endpoint succeeds
  const meRes = await fetch(`${BASE}/me`, {
    headers: { Authorization: `Bearer ${currentToken}` },
  });
  assert.equal(meRes.status, 200);

  // Logout-all
  const logoutRes = await fetch(`${BASE}/logout-all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${currentToken}` },
  });
  assert.equal(logoutRes.status, 200);

  // Subsequent me request fails
  const meAfterLogout = await fetch(`${BASE}/me`, {
    headers: { Authorization: `Bearer ${currentToken}` },
  });
  assert.equal(meAfterLogout.status, 401);
});

