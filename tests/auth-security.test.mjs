import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

// Generate disposable test email fixtures
const uniqueSuffix = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
const userA = {
  name: `Test User A ${uniqueSuffix}`,
  email: `test_a_${uniqueSuffix}@disposable-fixture.local`,
  password: 'Password123!',
};
const userB = {
  name: `Test User B ${uniqueSuffix}`,
  email: `test_b_${uniqueSuffix}@disposable-fixture.local`,
  password: 'Password456!',
};

let tokenA = '';
let userIdA = '';
let tokenB = '';
let userIdB = '';

test('1. Legitimate registration returns 201 and valid token', async () => {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(userA),
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.ok(data.token);
  assert.equal(data.user.email, userA.email);
  assert.equal(data.user.role, 'ATTENDEE');
  tokenA = data.token;
  userIdA = data.user.id;

  // Register User B
  const resB = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(userB),
  });
  assert.equal(resB.status, 201);
  const dataB = await resB.json();
  tokenB = dataB.token;
  userIdB = dataB.user.id;
});

test('2. Legitimate login returns 200 and verified session token', async () => {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userA.email, password: userA.password }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.token);
  assert.equal(data.user.id, userIdA);
});

test('3. Login with wrong password returns 401 Unauthorized', async () => {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userA.email, password: 'WrongPassword999!' }),
  });
  assert.equal(res.status, 401);
});

test('4. Existing-account takeover attempt via /register is rejected with 409 Conflict', async () => {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Hacker Takeover',
      email: userA.email,
      password: 'HackerNewPassword!',
    }),
  });
  assert.equal(res.status, 409);
  const data = await res.json();
  assert.match(data.error, /already exists/i);
});

test('5. Legacy email-only login bypass (/register-or-login) is disabled in production', async () => {
  const res = await fetch(`${API_BASE}/api/auth/register-or-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bypass Attempt', email: userA.email }),
  });
  assert.equal(res.status, 403);
});

test('6. Public demo user listing (/users) is disabled in production', async () => {
  const res = await fetch(`${API_BASE}/api/auth/users`);
  assert.equal(res.status, 403);
});

test('7. Unauthenticated role change is rejected with 401 Unauthorized', async () => {
  const res = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: userIdA, role: 'ORGANIZER' }),
  });
  assert.equal(res.status, 401);
});

test('8. Role tampering: User A cannot modify User B role (403 Forbidden)', async () => {
  const res = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({ userId: userIdB, role: 'ORGANIZER' }),
  });
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.match(data.error, /cannot modify the role of another account/i);
});

test('9. Role tampering: Non-admin cannot self-promote to ADMIN (403 Forbidden)', async () => {
  const res = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({ userId: userIdA, role: 'ADMIN' }),
  });
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.match(data.error, /Self-promotion to ADMIN is not permitted/i);
});

test('10. Authorized self-service onboarding: User A can switch role to ORGANIZER', async () => {
  const res = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({ userId: userIdA, role: 'ORGANIZER' }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.user.role, 'ORGANIZER');
  tokenA = data.token; // Update token with new role
});

test('11. Unverified Google credentials (mock profile bypass) is rejected with 400 Bad Request', async () => {
  const res = await fetch(`${API_BASE}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      profile: { email: `fake_google_${uniqueSuffix}@example.com`, name: 'Fake Google' },
    }),
  });
  assert.equal(res.status, 400);
});

test('12. Password recovery: request token, reset, single-use, session invalidation', async () => {
  // 12.1 Request password reset (with x-test-suite header to get test token for verification)
  const forgotRes = await fetch(`${API_BASE}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'true' },
    body: JSON.stringify({ email: userA.email }),
  });
  assert.equal(forgotRes.status, 200);
  const forgotData = await forgotRes.json();
  assert.ok(forgotData.success);
  assert.ok(forgotData.debugToken, 'Test token returned for integration fixture');

  const rawResetToken = forgotData.debugToken;

  // 12.2 Attempt reset with invalid token -> 400
  const invalidRes = await fetch(`${API_BASE}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'invalid_fake_token_123', newPassword: 'NewPassword123!' }),
  });
  assert.equal(invalidRes.status, 400);

  // 12.3 Reset password with valid token
  const newPass = 'BrandNewPassword999!';
  const resetRes = await fetch(`${API_BASE}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: rawResetToken, newPassword: newPass }),
  });
  assert.equal(resetRes.status, 200);

  // 12.4 Attempt to reuse the same token a second time (Single-use protection) -> 400
  const reuseRes = await fetch(`${API_BASE}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: rawResetToken, newPassword: 'AnotherPassword!' }),
  });
  assert.equal(reuseRes.status, 400);
  const reuseData = await reuseRes.json();
  assert.match(reuseData.error, /already been used/i);

  // 12.5 Old password can no longer login -> 401
  const oldLoginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userA.email, password: userA.password }),
  });
  assert.equal(oldLoginRes.status, 401);

  // 12.6 New password logs in successfully -> 200
  const newLoginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userA.email, password: newPass }),
  });
  assert.equal(newLoginRes.status, 200);
  const newLoginData = await newLoginRes.json();
  assert.ok(newLoginData.token);
  tokenA = newLoginData.token;
});

test('13. Session invalidation (logout-all) revokes all previously issued tokens', async () => {
  // First, verify current token works on /me
  const meRes1 = await fetch(`${API_BASE}/api/auth/me`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(meRes1.status, 200);

  // Call logout-all
  const logoutAllRes = await fetch(`${API_BASE}/api/auth/logout-all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(logoutAllRes.status, 200);

  // Now, the OLD token MUST fail on /me because tokenVersion has changed
  const meRes2 = await fetch(`${API_BASE}/api/auth/me`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(meRes2.status, 401);
  const meData = await meRes2.json();
  assert.match(meData.error, /invalidated/i);
});

test('14. Throttling triggers 429 Too Many Requests after 5 consecutive failed attempts', async () => {
  const dummyEmail = `throttle_${uniqueSuffix}@disposable.local`;
  let triggered429 = false;

  for (let i = 0; i < 7; i++) {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: dummyEmail, password: 'WrongPassword' }),
    });

    if (res.status === 429) {
      triggered429 = true;
      assert.ok(res.headers.get('retry-after'));
      break;
    }
  }

  assert.ok(triggered429, 'Rate limiter must trigger HTTP 429 Too Many Requests');
});

