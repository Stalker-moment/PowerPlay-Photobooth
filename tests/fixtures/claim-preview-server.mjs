// Explicit local visual fixture. No database, real sessions, contact persistence or mail.
import http from 'node:http';
import { readFileSync } from 'node:fs';
const sample = readFileSync(new URL('../../apps/web/public/photos/strip-1.jpg', import.meta.url));
http.createServer((req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','http://localhost:3013');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Cache-Control','no-store');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  if(req.url?.startsWith('/sample.jpg')){res.setHeader('Content-Type','image/jpeg');res.end(sample);return;}
  const match = req.url?.match(/^\/api\/booth\/session\/(design-locked|design-unlocked)(\/unlock)?$/);
  if(!match){res.writeHead(404);res.end('{}');return;}
  const unlocked=match[1]==='design-unlocked'||Boolean(match[2]);
  const payload={success:true,isUnlocked:unlocked,isMediaReady:true,uploadStatus:'COMPLETED',sessionId:'disposable-design-fixture',event:{id:'fixture',slug:'fixture',title:'PowerPlay · Contoh tampilan',date:'2026-11-16'},metadata:{filterType:'normal'},...(unlocked?{files:{stripUrl:'/sample.jpg',rawStills:['/sample.jpg','/sample.jpg'],rawVideos:[]}}:{requiredFields:['name','phone','gender']})};
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(payload));
}).listen(4105,'127.0.0.1',()=>console.log('Disposable claim preview ready on 4105'));
