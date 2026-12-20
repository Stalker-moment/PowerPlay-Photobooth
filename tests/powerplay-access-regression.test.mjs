import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const express = require('express');
const jwt = require('jsonwebtoken');
// Route tests use only in-memory disposable records; never connect to a database.
process.env.NODE_ENV = 'production';
const { prisma } = await import('../apps/api/dist/prisma.js');
const { JWT_SECRET } = await import('../apps/api/dist/config.js');
const { default: booth } = await import('../apps/api/dist/routes/booth.js');
const { default: userRoutes } = await import('../apps/api/dist/routes/user.js');
const { default: auth } = await import('../apps/api/dist/routes/auth.js');
let role = 'ATTENDEE';
let claim = { id: 'fixture', status: 'ACTIVE', expiresAt: new Date(Date.now()+60000), metadata: { isUnlocked:false, sessionId:'fixture', files:{} }, event:{slug:'fixture',title:'Fixture'} };
prisma.user.findUnique = async () => ({ id:'fixture-user', email:'fixture@example.invalid',role,tokenVersion:1 });
prisma.sessionClaim.findUnique = async () => claim;
let historyFilter;
prisma.sessionClaim.findMany = async args => { historyFilter=args.where; return []; };
prisma.passwordResetToken.updateMany = async () => ({count:0});
prisma.passwordResetToken.create = async () => ({});
const app=express(); app.use(express.json()); app.use('/booth',booth);app.use('/auth',auth);app.use('/user',userRoutes);
const server=app.listen(0,'127.0.0.1'); await new Promise(r=>server.once('listening',r));
const base=`http://127.0.0.1:${server.address().port}`;
const request=(url,method='GET',body,version=1)=>fetch(base+url,{method,headers:{'Content-Type':'application/json',Authorization:`Bearer ${jwt.sign({userId:'fixture-user',tokenVersion:version},JWT_SECRET)}`},body:body?JSON.stringify(body):undefined});
test.after(()=>server.close());
test('anonymous users cannot change settings, read leads/history, or record prints',async()=>{
 for(const [url,method] of [['/booth/settings','PUT'],['/booth/history','GET'],['/booth/print-job','POST']]) assert.equal((await fetch(base+url,{method})).status,401);
});
test('attendee role and versionless sessions cannot access administration',async()=>{
 assert.equal((await request('/booth/history')).status,403);
 assert.equal((await request('/booth/history','GET',null,null)).status,401);
});
test('organizer history is limited to owned events and global settings require admin',async()=>{
 role='ORGANIZER';assert.equal((await request('/booth/history')).status,200);
 assert.deepEqual(historyFilter,{event:{organizerId:'fixture-user'}});
 assert.equal((await request('/booth/settings','PUT',{captureDuration:60})).status,403);
});
test('admin setting limits reject invalid values and accept valid updates',async()=>{
 role='ADMIN';assert.equal((await request('/booth/settings','PUT',{captureDuration:-1})).status,400);
 assert.equal((await request('/booth/settings','PUT',{captureDuration:45})).status,200);
});
test('locked QR does not reveal assets or participant contacts',async()=>{
 role='ATTENDEE'; // Previous case used ADMIN, who is intentionally allowed staff retrieval.
 const response=await request('/booth/session/disposable-token'); const data=await response.json();
 assert.equal(response.status,200);assert.equal(data.files,undefined);assert.equal(data.lead,undefined);assert.equal(data.downloadAllUrl,undefined);
 assert.equal((await request('/booth/session/disposable-token/file/final/strip.png')).status,403);
 assert.equal((await request('/booth/session/disposable-token/download-all')).status,403);
});
test('revoked and expired sessions cannot retrieve files or archives',async()=>{
 claim.metadata.isUnlocked=true;
 for(const state of ['REVOKED','EXPIRED']) { claim.status=state;
 for(const suffix of ['/file/final/strip.png','/download-all']) assert.equal((await request('/booth/session/disposable-token'+suffix)).status,410); }
 claim.status='ACTIVE';claim.expiresAt=new Date(0);
 assert.equal((await request('/booth/session/disposable-token/file/final/strip.png')).status,410);
});
test('production password recovery never exposes a token via a client test header',async()=>{
 const response=await fetch(base+'/auth/forgot-password',{method:'POST',headers:{'Content-Type':'application/json','x-test-suite':'true'},body:JSON.stringify({email:'fixture@example.invalid'})});
 assert.equal(response.status,200);assert.equal((await response.json()).debugToken,undefined);
});

test('face enrollment requires participant details before processing a selfie',async()=>{
 role='ATTENDEE';
 assert.equal((await request('/user/fixture-user/selfie','POST',{})).status,403);
});
