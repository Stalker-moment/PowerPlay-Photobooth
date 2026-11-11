import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgData = {
  name: `Organizer Invitations ${uid}`,
  email: `org_inv_${uid}@cam-test.local`,
  password: 'Password123!',
};

const aliceData = {
  name: `Attendee Alice ${uid}`,
  email: `alice_${uid}@cam-test.local`,
  password: 'Password123!',
};

const bobData = {
  name: `Attendee Bob ${uid}`,
  email: `bob_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrg = '';
let userOrg = null;

let tokenAlice = '';
let userAlice = null;

let tokenBob = '';
let userBob = null;

let publicEvent = null;
let unlistedEvent = null;
let invitedEvent = null;
let aliceInviteToken = null;
let bobRevokedToken = null;
let bobRevokedInviteId = null;
let testMediaId = null;
let testMediaThumbUrl = null;
let testMediaPrevUrl = null;

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register 1 Organizer and 2 Attendees (Alice and Bob)', async () => {
  // 1. Organizer
  const resOrg = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'invitations' },
    body: JSON.stringify(orgData),
  });
  assert.equal(resOrg.status, 201);
  const dataOrg = await resOrg.json();
  tokenOrg = dataOrg.token;
  userOrg = dataOrg.user;

  // Onboard to ORGANIZER
  const resRole = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ userId: userOrg.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRole.status, 200);
  const dataRole = await resRole.json();
  tokenOrg = dataRole.token;

  // 2. Alice (Attendee)
  const resAlice = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'invitations' },
    body: JSON.stringify(aliceData),
  });
  assert.equal(resAlice.status, 201);
  const dataAlice = await resAlice.json();
  tokenAlice = dataAlice.token;
  userAlice = dataAlice.user;

  // 3. Bob (Attendee)
  const resBob = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'invitations' },
    body: JSON.stringify(bobData),
  });
  assert.equal(resBob.status, 201);
  const dataBob = await resBob.json();
  tokenBob = dataBob.token;
  userBob = dataBob.user;
});

test('Mode 1, 2, 3: Create PUBLIC, UNLISTED, and INVITED_ONLY events', async () => {
  // Public Event
  const resPub = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({
      title: `Public Gala ${uid}`,
      accessMode: 'PUBLIC',
      location: 'Jakarta',
    }),
  });
  assert.equal(resPub.status, 201);
  const dataPub = await resPub.json();
  publicEvent = dataPub.event;
  assert.equal(publicEvent.accessMode, 'PUBLIC');

  // Unlisted Event
  const resUnl = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({
      title: `Secret Showcase ${uid}`,
      accessMode: 'UNLISTED',
      location: 'Bandung',
    }),
  });
  assert.equal(resUnl.status, 201);
  const dataUnl = await resUnl.json();
  unlistedEvent = dataUnl.event;
  assert.equal(unlistedEvent.accessMode, 'UNLISTED');
  assert.ok(unlistedEvent.accessKey, 'Unlisted event must have an accessKey');

  // Invited Only Event
  const resInv = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({
      title: `VIP Private Conclave ${uid}`,
      accessMode: 'INVITED_ONLY',
      location: 'Surabaya',
    }),
  });
  assert.equal(resInv.status, 201);
  const dataInv = await resInv.json();
  invitedEvent = dataInv.event;
  assert.equal(invitedEvent.accessMode, 'INVITED_ONLY');

  // Upload 1 photo to invited event for media access checking
  const form = new FormData();
  form.append('file', new Blob([ONE_PIXEL_PNG], { type: 'image/png' }), 'vip_moment.png');
  const resUp = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOrg}` },
    body: form,
  });
  assert.equal(resUp.status, 201);
  const dataUp = await resUp.json();
  assert.ok(dataUp.items && dataUp.items.length > 0, 'Upload must return items array');
  testMediaId = dataUp.items[0].id;
  testMediaThumbUrl = dataUp.items[0].thumbnailUrl;
  testMediaPrevUrl = dataUp.items[0].previewUrl;
  assert.ok(testMediaId, 'testMediaId must be valid');
});

test('Directory visibility: Only PUBLIC events appear in public GET /api/events', async () => {
  // Public directory called anonymously
  const res = await fetch(`${API_BASE}/api/events`);
  assert.equal(res.status, 200);
  const data = await res.json();
  const slugs = (data.items || []).map((e) => e.slug);

  assert.ok(slugs.includes(publicEvent.slug), 'Public event must appear in public listing');
  assert.ok(!slugs.includes(unlistedEvent.slug), 'Unlisted event must NOT appear in public listing');
  assert.ok(!slugs.includes(invitedEvent.slug), 'Invited-only event must NOT appear in public listing');
});

test('Unlisted access: Requires valid accessKey; Bearer link is NOT membership for INVITED_ONLY', async () => {
  // 1. Unlisted event without key -> 403
  const resNoKey = await fetch(`${API_BASE}/api/events/${unlistedEvent.slug}`);
  assert.equal(resNoKey.status, 403);

  // 2. Unlisted event with wrong key -> 403
  const resWrongKey = await fetch(`${API_BASE}/api/events/${unlistedEvent.slug}?accessKey=invalid_key_999`);
  assert.equal(resWrongKey.status, 403);

  // 3. Unlisted event with valid key -> 200
  const resValidKey = await fetch(`${API_BASE}/api/events/${unlistedEvent.slug}?accessKey=${unlistedEvent.accessKey}`);
  assert.equal(resValidKey.status, 200);

  // 4. "An unlisted bearer link is not authenticated membership":
  // Attempting to use unlisted accessKey on an INVITED_ONLY event must be rejected
  const resInvWithKey = await fetch(
    `${API_BASE}/api/events/${invitedEvent.slug}?accessKey=${unlistedEvent.accessKey}`
  );
  assert.ok([401, 403].includes(resInvWithKey.status), 'Bearer link must not grant access to INVITED_ONLY events');
});

test('Guessed slugs & unauthorized access on INVITED_ONLY event return 401 or 403', async () => {
  // Anonymous guest tries to guess slug
  const resAnon = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}`);
  assert.ok([401, 403].includes(resAnon.status));

  // Non-member attendee Bob tries to access
  const resBob = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBob.status, 403);

  // Non-member attendee Bob tries to access event media
  const resBobMedia = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/media`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobMedia.status, 403);

  // Non-member attendee Bob tries direct thumbnail access
  const resBobThumb = await fetch(`${API_BASE}${testMediaThumbUrl}`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobThumb.status, 403);
});

test('Invitation lifecycle: Create invitation, list invitations, and revoke invitation', async () => {
  // 1. Organizer invites Alice
  const resInviteAlice = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ email: aliceData.email }),
  });
  assert.equal(resInviteAlice.status, 201);
  const dataInviteAlice = await resInviteAlice.json();
  assert.ok(dataInviteAlice.inviteToken, 'Invitation response must include raw inviteToken');
  aliceInviteToken = dataInviteAlice.inviteToken;

  // 2. Organizer invites Bob (to be revoked)
  const resInviteBob = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ email: bobData.email }),
  });
  assert.equal(resInviteBob.status, 201);
  const dataInviteBob = await resInviteBob.json();
  bobRevokedToken = dataInviteBob.inviteToken;
  bobRevokedInviteId = dataInviteBob.invitation.id;

  // 3. Organizer lists invitations
  const resList = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/invitations`, {
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resList.status, 200);
  const dataList = await resList.json();
  assert.equal(dataList.invitations.length, 2);

  // 4. Organizer revokes Bob's invitation
  const resRevoke = await fetch(
    `${API_BASE}/api/events/${invitedEvent.slug}/invitations/${bobRevokedInviteId}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenOrg}` },
    }
  );
  assert.equal(resRevoke.status, 200);

  // 5. Bob tries to accept revoked invitation -> 403
  const resAcceptRevoked = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ token: bobRevokedToken }),
  });
  assert.equal(resAcceptRevoked.status, 403, 'Revoked invitation must be rejected with 403');
});

test('Forwarded invitation rejection: Bob cannot accept Alice’s invitation token', async () => {
  // Bob tries to accept Alice's token using Bob's account
  const resForwarded = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ token: aliceInviteToken }),
  });
  assert.equal(resForwarded.status, 403, 'Forwarded invitation to different email must be rejected with 403');
  const errData = await resForwarded.json();
  assert.match(errData.error, /Forwarded invites cannot be claimed/i);
});

test('Valid acceptance: Alice accepts her invitation and gains EventMember access', async () => {
  // Alice accepts her invitation
  const resAccept = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ token: aliceInviteToken }),
  });
  assert.ok([200, 201].includes(resAccept.status));
  const dataAccept = await resAccept.json();
  assert.ok(dataAccept.member);

  // Attempting to accept again is idempotent (already a member)
  const resAcceptAgain = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ token: aliceInviteToken }),
  });
  assert.equal(resAcceptAgain.status, 200);
  const dataAcceptAgain = await resAcceptAgain.json();
  assert.equal(dataAcceptAgain.alreadyMember, true);

  // Alice now accesses event details
  const resAliceEvent = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceEvent.status, 200);

  // Alice accesses event media
  const resAliceMedia = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/media`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceMedia.status, 200);
  const mediaData = await resAliceMedia.json();
  assert.equal(mediaData.items.length, 1);

  // Alice accesses media thumbnail
  const resAliceThumb = await fetch(`${API_BASE}${testMediaThumbUrl}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceThumb.status, 200);

  // Alice accesses media preview
  const resAlicePrev = await fetch(`${API_BASE}${testMediaPrevUrl}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAlicePrev.status, 200);
});

test('Member removal: Organizer removes Alice, immediately revoking all access', async () => {
  // 1. Organizer lists members and verifies Alice is listed
  const resMembers = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/members`, {
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resMembers.status, 200);
  const membersData = await resMembers.json();
  assert.ok(membersData.members.some((m) => m.user.id === userAlice.id));

  // 2. Organizer removes Alice
  const resRemove = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/members/${userAlice.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resRemove.status, 200);

  // 3. Alice immediately loses access to event details -> 403
  const resAliceRevokedEvent = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceRevokedEvent.status, 403);

  // 4. Alice immediately loses access to event media -> 403
  const resAliceRevokedMedia = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/media`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceRevokedMedia.status, 403);

  // 5. Alice immediately loses access to media thumbnails -> 403
  const resAliceRevokedThumb = await fetch(`${API_BASE}${testMediaThumbUrl}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceRevokedThumb.status, 403);
});

test('Global gallery isolation: Private event media never leaks to non-members in global search', async () => {
  // 1. Without face scan, global personal matching is locked (403)
  const resGlobalAlice = await fetch(`${API_BASE}/api/gallery/my-media`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resGlobalAlice.status, 403);
  const dataGlobal = await resGlobalAlice.json();
  assert.equal(dataGlobal.locked, true);

  // 2. Uninvited Bob cannot access scoped face search in private event -> 403
  const resBobSearch = await fetch(
    `${API_BASE}/api/events/${invitedEvent.slug}/my-media?userId=${userBob.id}`,
    {
      headers: { Authorization: `Bearer ${tokenBob}` },
    }
  );
  assert.equal(resBobSearch.status, 403);

  // 3. Removed Alice cannot access scoped face search in private event -> 403
  const resAliceSearch = await fetch(
    `${API_BASE}/api/events/${invitedEvent.slug}/my-media?userId=${userAlice.id}`,
    {
      headers: { Authorization: `Bearer ${tokenAlice}` },
    }
  );
  assert.equal(resAliceSearch.status, 403);

  // 4. Organizer Alpha retains full owner access to private event media
  const resOrgMedia = await fetch(`${API_BASE}/api/events/${invitedEvent.slug}/media`, {
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resOrgMedia.status, 200);
  const orgMediaData = await resOrgMedia.json();
  assert.equal(orgMediaData.items.length, 1);
  assert.equal(orgMediaData.items[0].id, testMediaId);
});
