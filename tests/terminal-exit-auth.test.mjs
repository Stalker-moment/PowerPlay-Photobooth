import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const express = require('express'); const bcrypt = require('bcryptjs');
const { prisma } = await import('../apps/api/dist/prisma.js');
const { default: router } = await import('../apps/api/dist/routes/terminal.js');
const passwordHash = await bcrypt.hash('disposable-fixture-password', 4);
let role = 'ADMIN'; let found = true;
prisma.user.findUnique = async () => found ? { role, passwordHash } : null;
const app = express(); app.use(express.json()); app.use(router);
const server = app.listen(0,'127.0.0.1'); await new Promise(resolve => server.once('listening',resolve));
test.after(() => server.close());
const base = `http://127.0.0.1:${server.address().port}`;
const request = body => fetch(base+'/authorize-exit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('server authorizes only valid ADMIN password and never issues a login token',async()=>{
  const response = await request({ email:'fixture@example.invalid', password:'disposable-fixture-password' });
  assert.equal(response.status,200); assert.equal(response.headers.get('cache-control'),'no-store'); assert.deepEqual(await response.json(),{authorized:true});
});
test('attendee role, wrong password and missing account all fail with the same error',async()=>{
  const errors=[];
  role='ATTENDEE'; errors.push(await (await request({email:'fixture@example.invalid',password:'disposable-fixture-password'})).json());
  role='ADMIN'; errors.push(await (await request({email:'fixture@example.invalid',password:'wrong'})).json());
  found=false; errors.push(await (await request({email:'unknown@example.invalid',password:'wrong'})).json());
  assert.deepEqual(errors[0],errors[1]); assert.deepEqual(errors[1],errors[2]);
});
test('rate limit cannot be bypassed by test or forwarded headers',async()=>{
  await request({email:'one@example.invalid',password:'wrong'}); await request({email:'two@example.invalid',password:'wrong'});
  const response=await fetch(base+'/authorize-exit',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-for':'different','x-test-bypass-rate-limit':'true'},body:JSON.stringify({email:'three@example.invalid',password:'wrong'})});
  assert.equal(response.status,429); assert.ok(Number(response.headers.get('retry-after'))>0);
});
