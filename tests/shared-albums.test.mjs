import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';

const API_BASE = 'http://localhost:4000';
const uid = Math.random().toString(36).substring(2, 10);

const orgData = {
  name: `Org Albums ${uid}`,
  email: `org_alb_${uid}@cam-test.local`,
  password: 'Password123!',
};

const aliceData = {
  name: `Alice Curator ${uid}`,
  email: `alice_alb_${uid}@cam-test.local`,
  password: 'Password123!',
};

const bobData = {
  name: `Bob Contributor ${uid}`,
  email: `bob_alb_${uid}@cam-test.local`,
  password: 'Password123!',
};

const charlieData = {
  name: `Charlie Viewer ${uid}`,
  email: `charlie_alb_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrg = '';
let userOrg = null;

let tokenAlice = '';
let userAlice = null;

let tokenBob = '';
let userBob = null;

let tokenCharlie = '';
let userCharlie = null;

let eventA = null;
let eventPrivateB = null;

let photoA1Id = null;
let photoA2Id = null;
let photoB1Id = null;

let sharedAlbumId = '';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('Setup: Register Org, Alice, Bob, Charlie, create public & private events and media', async () => {
  // 1. Organizer
  const resOrg = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'shared-albums' },
    body: JSON.stringify(orgData),
  });
  assert.equal(resOrg.status, 201);
  const dataOrg = await resOrg.json();
  tokenOrg = dataOrg.token;
  userOrg = dataOrg.user;

  // Set Org role to ORGANIZER
  const resRoleOrg = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ userId: userOrg.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRoleOrg.status, 200);

  // 2. Alice
  const resAlice = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'shared-albums' },
    body: JSON.stringify(aliceData),
  });
  assert.equal(resAlice.status, 201);
  const dataAlice = await resAlice.json();
  tokenAlice = dataAlice.token;
  userAlice = dataAlice.user;

  // 3. Bob
  const resBob = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'shared-albums' },
    body: JSON.stringify(bobData),
  });
  assert.equal(resBob.status, 201);
  const dataBob = await resBob.json();
  tokenBob = dataBob.token;
  userBob = dataBob.user;

  // 4. Charlie
  const resCharlie = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'shared-albums' },
    body: JSON.stringify(charlieData),
  });
  assert.equal(resCharlie.status, 201);
  const dataCharlie = await resCharlie.json();
  tokenCharlie = dataCharlie.token;
  userCharlie = dataCharlie.user;

  // 5. Create Public Event A
  const resEvA = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({
      title: `Public Fest A ${uid}`,
      description: 'Public community festival',
      date: '2026-11-20',
      location: 'Bandung',
      isPublic: true,
      accessMode: 'PUBLIC',
    }),
  });
  assert.equal(resEvA.status, 201);
  eventA = (await resEvA.json()).event;

  // 6. Create Private Event B (INVITED_ONLY)
  const resEvB = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({
      title: `Private Gala B ${uid}`,
      description: 'Exclusive private gala',
      date: '2026-11-21',
      location: 'Jakarta',
      isPublic: false,
      accessMode: 'INVITED_ONLY',
    }),
  });
  assert.equal(resEvB.status, 201);
  eventPrivateB = (await resEvB.json()).event;

  // 7. Upload Photo A1 and Photo A2 to Event A
  const boundary = '----WebKitFormBoundaryAlbumTest' + uid;
  const bodyBuffer1 = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="photos"; filename="a1.png"\r\nContent-Type: image/png\r\n\r\n`
    ),
    ONE_PIXEL_PNG,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const resUpA1 = await fetch(`${API_BASE}/api/events/${eventA.slug}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: bodyBuffer1,
  });
  assert.equal(resUpA1.status, 201);
  photoA1Id = (await resUpA1.json()).items[0].id;

  const resUpA2 = await fetch(`${API_BASE}/api/events/${eventA.slug}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: bodyBuffer1,
  });
  assert.equal(resUpA2.status, 201);
  photoA2Id = (await resUpA2.json()).items[0].id;

  // 8. Upload Photo B1 to Private Event B
  const resUpB1 = await fetch(`${API_BASE}/api/events/${eventPrivateB.slug}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${tokenOrg}`,
    },
    body: bodyBuffer1,
  });
  assert.equal(resUpB1.status, 201);
  photoB1Id = (await resUpB1.json()).items[0].id;

  // 9. Invite Alice to Private Event B and Alice accepts
  const resInviteAlice = await fetch(`${API_BASE}/api/events/${eventPrivateB.slug}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrg}` },
    body: JSON.stringify({ email: userAlice.email, role: 'ATTENDEE' }),
  });
  assert.equal(resInviteAlice.status, 201);
  const inviteDataAlice = await resInviteAlice.json();
  const inviteTokenAlice = inviteDataAlice.inviteToken;

  const resAcceptAlice = await fetch(`${API_BASE}/api/events/${eventPrivateB.slug}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ token: inviteTokenAlice }),
  });
  assert.equal(resAcceptAlice.status, 201);
  // Alice is now legitimate member of Event B; Bob and Charlie are NOT members!
});

test('1. Album Creation & Owner Role: Creator is registered as OWNER and non-members are forbidden', async () => {
  // Alice creates shared album
  const resCreate = await fetch(`${API_BASE}/api/albums`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({
      title: 'Alice Family & Friends',
      description: 'Photos curated from Bandung and Private Gala',
    }),
  });
  assert.equal(resCreate.status, 201);
  const dataCreate = await resCreate.json();
  assert.equal(dataCreate.success, true);
  assert.ok(dataCreate.album.id);
  assert.equal(dataCreate.album.title, 'Alice Family & Friends');
  assert.equal(dataCreate.album.ownerId, userAlice.id);
  sharedAlbumId = dataCreate.album.id;

  // Alice queries album details
  const resDetailsAlice = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resDetailsAlice.status, 200);
  const dataDetailsAlice = await resDetailsAlice.json();
  assert.equal(dataDetailsAlice.album.currentUserRole, 'OWNER');
  assert.equal(dataDetailsAlice.album.members.length, 1);
  assert.equal(dataDetailsAlice.album.members[0].userId, userAlice.id);
  assert.equal(dataDetailsAlice.album.members[0].role, 'OWNER');

  // Alice queries her album list
  const resListAlice = await fetch(`${API_BASE}/api/albums`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resListAlice.status, 200);
  const dataListAlice = await resListAlice.json();
  assert.equal(dataListAlice.count, 1);
  assert.equal(dataListAlice.albums[0].id, sharedAlbumId);
  assert.equal(dataListAlice.albums[0].userRole, 'OWNER');

  // Bob (not a member) queries album details -> 403 Forbidden
  const resDetailsBob = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resDetailsBob.status, 403);

  // Unauthenticated user -> 401 Unauthorized
  const resAnon = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}`);
  assert.equal(resAnon.status, 401);
});

test('2. Adding Media & Permissions Recheck: Allows authorized media and blocks unauthorized private media', async () => {
  // Alice adds Photo A1 (public event) and Photo B1 (private event where Alice is a member)
  const resAdd = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ mediaIds: [photoA1Id, photoB1Id] }),
  });
  assert.equal(resAdd.status, 201);
  const dataAdd = await resAdd.json();
  assert.equal(dataAdd.success, true);
  assert.equal(dataAdd.addedCount, 2);

  // Duplicate addition is handled gracefully
  const resDup = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ mediaIds: [photoA1Id] }),
  });
  assert.equal(resDup.status, 201);

  // Bob creates an album and tries to add Photo B1 (Private Event B where Bob is NOT a member)
  const resCreateBob = await fetch(`${API_BASE}/api/albums`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ title: "Bob's Sneak Album" }),
  });
  assert.equal(resCreateBob.status, 201);
  const bobAlbumId = (await resCreateBob.json()).album.id;

  const resSneak = await fetch(`${API_BASE}/api/albums/${bobAlbumId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ mediaIds: [photoB1Id] }),
  });
  assert.equal(resSneak.status, 403, 'Bob must be rejected when adding media from private event he cannot access');
});

test('3. Revocable Invitations & Token Hashing: Creates opaque token and supports revocation', async () => {
  // Alice invites Bob as CONTRIBUTOR
  const resInviteBob = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ email: userBob.email, role: 'CONTRIBUTOR', expiresInDays: 5 }),
  });
  assert.equal(resInviteBob.status, 201);
  const dataInviteBob = await resInviteBob.json();
  assert.ok(dataInviteBob.inviteToken);
  assert.equal(dataInviteBob.invitation.role, 'CONTRIBUTOR');
  assert.equal(dataInviteBob.invitation.email, userBob.email.toLowerCase());

  // Verify in database: stored value is SHA-256 hash, not plaintext token
  const expectedHash = crypto.createHash('sha256').update(dataInviteBob.inviteToken).digest('hex');
  const dbHash = execSync(
    `python -c "import psycopg; conn = psycopg.connect('postgresql://postgres:postgres@localhost:5432/event_gallery'); cur = conn.cursor(); cur.execute('SELECT token_hash FROM shared_album_invitations WHERE id = %s', ('${dataInviteBob.invitation.id}',)); print(cur.fetchone()[0]); conn.close()"`
  ).toString().trim();
  assert.equal(dbHash, expectedHash, 'Database must store SHA-256 token hash');

  // Alice lists invitations -> shows 1 pending
  const resListInv = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resListInv.status, 200);
  const dataListInv = await resListInv.json();
  assert.equal(dataListInv.count, 1);

  // Alice invites Charlie and then revokes it
  const resInviteCharlie = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ email: userCharlie.email, role: 'VIEWER' }),
  });
  assert.equal(resInviteCharlie.status, 201);
  const dataInviteCharlie = await resInviteCharlie.json();

  const resRevoke = await fetch(
    `${API_BASE}/api/albums/${sharedAlbumId}/invitations/${dataInviteCharlie.invitation.id}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenAlice}` },
    }
  );
  assert.equal(resRevoke.status, 200);

  // Charlie attempts to accept revoked token -> 403 Forbidden
  const resAcceptRevoked = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenCharlie}` },
    body: JSON.stringify({ token: dataInviteCharlie.inviteToken }),
  });
  assert.equal(resAcceptRevoked.status, 403, 'Revoked token cannot be accepted');
});

test('4. Recipient Verification on Acceptance: Prevents forwarded token abuse and registers member', async () => {
  // Alice invites Bob
  const resInviteBob = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ email: userBob.email, role: 'CONTRIBUTOR' }),
  });
  assert.equal(resInviteBob.status, 201);
  const bobToken = (await resInviteBob.json()).inviteToken;

  // Charlie tries to accept Bob's invitation -> 403 Forbidden
  const resForwardTheft = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenCharlie}` },
    body: JSON.stringify({ token: bobToken }),
  });
  assert.equal(resForwardTheft.status, 403, 'Forwarded token abuse must be rejected with 403');

  // Bob accepts his legitimate token -> 201 Created
  const resAcceptBob = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ token: bobToken }),
  });
  assert.equal(resAcceptBob.status, 201);
  const dataAcceptBob = await resAcceptBob.json();
  assert.equal(dataAcceptBob.member.userId, userBob.id);
  assert.equal(dataAcceptBob.member.role, 'CONTRIBUTOR');

  // Replay: Bob accepts again -> reports alreadyMember
  const resReplay = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ token: bobToken }),
  });
  assert.equal(resReplay.status, 200);
  assert.equal((await resReplay.json()).alreadyMember, true);
});

test('5. Member Role Capabilities: Contributor can add media, but cannot invite or edit album metadata', async () => {
  // Bob (CONTRIBUTOR) adds Photo A2 (which Bob has access to) -> 201 Created
  const resBobAdd = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ mediaIds: [photoA2Id] }),
  });
  assert.equal(resBobAdd.status, 201);

  // Bob tries to update album title -> 403 Forbidden
  const resBobEdit = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ title: 'Hijacked Album Name' }),
  });
  assert.equal(resBobEdit.status, 403, 'Contributor cannot update album metadata');

  // Bob tries to delete album -> 403 Forbidden
  const resBobDelete = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobDelete.status, 403, 'Contributor cannot delete album');

  // Bob tries to invite Charlie -> 403 Forbidden
  const resBobInvite = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenBob}` },
    body: JSON.stringify({ email: userCharlie.email }),
  });
  assert.equal(resBobInvite.status, 403, 'Contributor cannot invite new members');
});

test('6. Private-Media Leakage Invariance: Sharing never widens underlying event permissions', async () => {
  // The album currently contains:
  // - Photo A1 (Public Event A) - added by Alice
  // - Photo B1 (Private Event B) - added by Alice
  // - Photo A2 (Public Event A) - added by Bob

  // 6a. Alice (member of Event B) queries album media:
  const resMediaAlice = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resMediaAlice.status, 200);
  const dataMediaAlice = await resMediaAlice.json();
  const aliceMediaIds = dataMediaAlice.items.map((i) => i.id);
  assert.ok(aliceMediaIds.includes(photoA1Id), 'Alice sees Photo A1');
  assert.ok(aliceMediaIds.includes(photoB1Id), 'Alice sees Photo B1 (she is a member of Event B)');
  assert.ok(aliceMediaIds.includes(photoA2Id), 'Alice sees Photo A2');
  assert.equal(dataMediaAlice.hiddenRestrictedCount, 0, 'Alice has 0 restricted photos');

  // 6b. Bob (member of Album, but NOT a member of Private Event B) queries album media:
  const resMediaBob = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resMediaBob.status, 200);
  const dataMediaBob = await resMediaBob.json();
  const bobMediaIds = dataMediaBob.items.map((i) => i.id);

  assert.ok(bobMediaIds.includes(photoA1Id), 'Bob sees Photo A1');
  assert.ok(bobMediaIds.includes(photoA2Id), 'Bob sees Photo A2');
  assert.equal(
    bobMediaIds.includes(photoB1Id),
    false,
    'CRITICAL: Photo B1 from private event MUST NOT be leaked to Bob!'
  );
  assert.equal(dataMediaBob.hiddenRestrictedCount, 1, 'Restricted photo count is accurately tracked');

  // 6c. Biometric Privacy Invariance: Verify zero ArcFace vectors, match confidence, or feedback leaked
  for (const item of dataMediaBob.items) {
    assert.equal(item.faceEmbedding, undefined);
    assert.equal(item.confidence, undefined);
    assert.equal(item.similarityScore, undefined);
    assert.equal(item.userFeedback, undefined);
  }
});

test('7. Media Removal & Contributor Boundaries: Contributor can only remove own additions; Owner can remove any', async () => {
  // Bob (CONTRIBUTOR) attempts to remove Photo A1 (added by Alice) -> 403 Forbidden
  const resBobDelA1 = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media/${photoA1Id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobDelA1.status, 403, 'Contributor cannot remove media added by other users');

  // Bob removes Photo A2 (added by Bob) -> 200 OK
  const resBobDelA2 = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media/${photoA2Id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobDelA2.status, 200);

  // Alice (OWNER) removes Photo A1 -> 200 OK
  const resAliceDelA1 = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media/${photoA1Id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resAliceDelA1.status, 200);
});

test('8. Source Deletion & Cascading Retention: Deleting media from event unlinks cleanly from album', async () => {
  // Re-add Photo A1 to album
  await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ mediaIds: [photoA1Id] }),
  });

  // Org A deletes Photo A1 from Event A
  const resDelSource = await fetch(`${API_BASE}/api/media/${photoA1Id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenOrg}` },
  });
  assert.equal(resDelSource.status, 200);

  // Query album media -> Photo A1 is gone, no crash or hanging foreign keys
  const resQuery = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resQuery.status, 200);
  const dataQuery = await resQuery.json();
  const ids = dataQuery.items.map((i) => i.id);
  assert.equal(ids.includes(photoA1Id), false, 'Deleted source media must not appear in shared album');
});

test('9. Membership Revocation, Leaving Album & Album Deletion Lifecycle', async () => {
  // Alice (OWNER) removes Bob from album
  const resRemoveBob = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/members/${userBob.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resRemoveBob.status, 200);

  // Bob is immediately barred with 403 Forbidden
  const resBobBarred = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}`, {
    headers: { Authorization: `Bearer ${tokenBob}` },
  });
  assert.equal(resBobBarred.status, 403, 'Removed member is forbidden from viewing album');

  // Alice invites Charlie as VIEWER
  const resInviteCharlie = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAlice}` },
    body: JSON.stringify({ email: userCharlie.email, role: 'VIEWER' }),
  });
  assert.equal(resInviteCharlie.status, 201);
  const charlieToken = (await resInviteCharlie.json()).inviteToken;

  // Charlie accepts
  const resAcceptCharlie = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/invitations/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenCharlie}` },
    body: JSON.stringify({ token: charlieToken }),
  });
  assert.equal(resAcceptCharlie.status, 201);

  // Charlie (VIEWER) tries to add media -> 403 Forbidden
  const resCharlieAdd = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenCharlie}` },
    body: JSON.stringify({ mediaIds: [photoA2Id] }),
  });
  assert.equal(resCharlieAdd.status, 403, 'Viewer cannot add media');

  // Charlie leaves album himself
  const resCharlieLeave = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}/members/${userCharlie.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenCharlie}` },
  });
  assert.equal(resCharlieLeave.status, 200);

  // Alice deletes album
  const resDeleteAlbum = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resDeleteAlbum.status, 200);

  // Query deleted album -> 404 Not Found
  const resCheckDeleted = await fetch(`${API_BASE}/api/albums/${sharedAlbumId}`, {
    headers: { Authorization: `Bearer ${tokenAlice}` },
  });
  assert.equal(resCheckDeleted.status, 404);
});

