import test from 'node:test';
import assert from 'node:assert/strict';

const API_BASE = 'http://localhost:4000';

const uid = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

const orgAData = {
  name: `Org A Templates ${uid}`,
  email: `orga_tmpl_${uid}@cam-test.local`,
  password: 'Password123!',
};

const orgBData = {
  name: `Org B Templates ${uid}`,
  email: `orgb_tmpl_${uid}@cam-test.local`,
  password: 'Password123!',
};

const attendeeData = {
  name: `Attendee Templates ${uid}`,
  email: `attendee_tmpl_${uid}@cam-test.local`,
  password: 'Password123!',
};

let tokenOrgA = '';
let userOrgA = null;

let tokenOrgB = '';
let userOrgB = null;

let tokenAttendee = '';
let userAttendee = null;

let publicEvent = null;
let unlistedEvent = null;

test('Setup: Register Org A, Org B, Attendee, and create test events', async () => {
  // 1. Org A
  const resOrgA = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'booth-templates' },
    body: JSON.stringify(orgAData),
  });
  assert.equal(resOrgA.status, 201);
  const dataOrgA = await resOrgA.json();
  tokenOrgA = dataOrgA.token;
  userOrgA = dataOrgA.user;

  const resRoleA = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({ userId: userOrgA.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRoleA.status, 200);

  // 2. Org B
  const resOrgB = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'booth-templates' },
    body: JSON.stringify(orgBData),
  });
  assert.equal(resOrgB.status, 201);
  const dataOrgB = await resOrgB.json();
  tokenOrgB = dataOrgB.token;
  userOrgB = dataOrgB.user;

  const resRoleB = await fetch(`${API_BASE}/api/auth/role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}` },
    body: JSON.stringify({ userId: userOrgB.id, role: 'ORGANIZER' }),
  });
  assert.equal(resRoleB.status, 200);

  // 3. Attendee
  const resAtt = await fetch(`${API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-suite': 'booth-templates' },
    body: JSON.stringify(attendeeData),
  });
  assert.equal(resAtt.status, 201);
  const dataAtt = await resAtt.json();
  tokenAttendee = dataAtt.token;
  userAttendee = dataAtt.user;

  // 4. Create Public Event by Org A
  const resPub = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      title: `Public Gala ${uid}`,
      description: 'Public gala event with booth',
      isPublic: true,
      accessMode: 'PUBLIC',
    }),
  });
  assert.equal(resPub.status, 201);
  const dataPub = await resPub.json();
  publicEvent = dataPub.event;

  // 5. Create Unlisted Event with AccessKey by Org A
  const resUnlist = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({
      title: `Secret Party ${uid}`,
      description: 'Private unlisted party',
      isPublic: false,
      accessMode: 'UNLISTED',
    }),
  });
  assert.equal(resUnlist.status, 201);
  const dataUnlist = await resUnlist.json();
  unlistedEvent = dataUnlist.event;
  assert.ok(unlistedEvent.accessKey, 'Unlisted event should have accessKey generated');
});

test('Test 1: Default photobooth template fallback returns standard CAM. styles', async () => {
  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.isCustom, false);
  assert.equal(data.template.layout, '4-cut');
  assert.equal(data.template.style, 'signature');
  assert.equal(data.template.primaryColor, '#5076AE');
  assert.equal(data.template.backgroundColor, '#DDE9F8');
  assert.ok(Array.isArray(data.template.poseGuidance));
  assert.ok(data.template.poseGuidance.length >= 4);
});

test('Test 2: Event owner updates photobooth template with custom brand settings', async () => {
  const customPayload = {
    name: 'Branded 2x2 Grid',
    layout: 'grid-4',
    style: 'film',
    primaryColor: '#223751',
    backgroundColor: '#F3F7FC',
    textColor: '#171714',
    borderColor: '#D8D4CB',
    customTitle: 'Exclusive UNS Gala',
    customSubtitle: 'Capture at moment 2026',
    poseGuidance: ['Peace sign', 'Double thumb up', 'Silly face', 'Heart pose'],
    logoUrl: 'https://example.com/assets/uns-logo.png',
  };

  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify(customPayload),
  });

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.template.layout, 'grid-4');
  assert.equal(data.template.style, 'film');
  assert.equal(data.template.primaryColor, '#223751');
  assert.equal(data.template.backgroundColor, '#F3F7FC');
  assert.equal(data.template.customTitle, 'Exclusive UNS Gala');
  assert.equal(data.template.customSubtitle, 'Capture at moment 2026');
  assert.deepEqual(data.template.poseGuidance, ['Peace sign', 'Double thumb up', 'Silly face', 'Heart pose']);
});

test('Test 3: Verification of persistent template via GET', async () => {
  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  assert.equal(data.isCustom, true);
  assert.equal(data.template.layout, 'grid-4');
  assert.equal(data.template.style, 'film');
  assert.equal(data.template.customTitle, 'Exclusive UNS Gala');
});

test('Test 4: Input validation - Rejects invalid layout with 400', async () => {
  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({ layout: 'invalid-layout-9-cut' }),
  });

  assert.equal(res.status, 400);
  const data = await res.json();
  assert.match(data.error, /Invalid layout/i);
});

test('Test 5: Input validation - Rejects invalid style with 400', async () => {
  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({ style: 'cyberpunk-neon-matrix' }),
  });

  assert.equal(res.status, 400);
  const data = await res.json();
  assert.match(data.error, /Invalid style/i);
});

test('Test 6: Input validation - Rejects invalid hex color format with 400', async () => {
  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({ primaryColor: 'rgb(255,0,0)' }),
  });

  assert.equal(res.status, 400);
  const data = await res.json();
  assert.match(data.error, /Invalid primaryColor format/i);
});

test('Test 7: Security - Asset URL sanitization blocks unsafe protocol', async () => {
  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
    body: JSON.stringify({ overlayUrl: 'javascript:alert(1)' }),
  });

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.template.overlayUrl, null, 'Unsafe javascript: protocol must be sanitized to null');
});

test('Test 8: Authorization boundary - Non-owner Organizer B is forbidden (403)', async () => {
  // Org B attempts to update Org A's template
  const resUpdate = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}` },
    body: JSON.stringify({ layout: 'wide-3' }),
  });
  assert.equal(resUpdate.status, 403);
  const dataUpdate = await resUpdate.json();
  assert.match(dataUpdate.error, /Forbidden/i);

  // Org B attempts to reset Org A's template
  const resReset = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgB}` },
  });
  assert.equal(resReset.status, 403);
});

test('Test 9: Authorization boundary - Attendee and Unauthenticated callers are rejected', async () => {
  // Attendee
  const resAtt = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenAttendee}` },
    body: JSON.stringify({ layout: 'wide-3' }),
  });
  assert.equal(resAtt.status, 403);

  // Unauthenticated
  const resUnauth = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ layout: 'wide-3' }),
  });
  assert.equal(resUnauth.status, 401);
});

test('Test 10: Private unlisted event access protection', async () => {
  // Unlisted event template without accessKey -> 403 Forbidden
  const resNoKey = await fetch(`${API_BASE}/api/events/${unlistedEvent.slug}/template`);
  assert.equal(resNoKey.status, 403);

  // With valid accessKey in query -> 200 OK
  const resWithKey = await fetch(
    `${API_BASE}/api/events/${unlistedEvent.slug}/template?accessKey=${unlistedEvent.accessKey}`
  );
  assert.equal(resWithKey.status, 200);
  const data = await resWithKey.json();
  assert.equal(data.success, true);
});

test('Test 11: Reset template to CAM. default', async () => {
  const res = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOrgA}` },
  });
  assert.equal(res.status, 200);

  // Verify GET returns default CAM. fallback
  const resGet = await fetch(`${API_BASE}/api/events/${publicEvent.slug}/template`);
  assert.equal(resGet.status, 200);
  const dataGet = await resGet.json();
  assert.equal(dataGet.isCustom, false);
  assert.equal(dataGet.template.layout, '4-cut');
  assert.equal(dataGet.template.style, 'signature');
});

