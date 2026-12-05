import {testMailbox,withEmailCode} from './mailbox.mjs';
const inbox=testMailbox();
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('Vercel Turso handler supports setup, login and hierarchy',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'agridoot-vercel-'));
 process.env.TURSO_DATABASE_URL='file:'+join(dir,'cloud-test.sqlite').replaceAll('\\','/');
 delete process.env.TURSO_AUTH_TOKEN;
 const {default:handler}=await import('../api/[...path].mjs?test='+Date.now());
 let cookie='',csrf='';
 async function call(path,method='GET',body){let statusCode,headers={},payload;let req={method,query:{path:path.split('/')},body,headers:{'content-type':'application/json',...(cookie?{cookie}:{}),...(csrf?{'x-csrf-token':csrf}:{})}};let res={setHeader(k,v){headers[k.toLowerCase()]=v;return this},status(n){statusCode=n;return this},json(d){payload=d;return this}};await handler(req,res);if(headers['set-cookie'])cookie=headers['set-cookie'].split(';')[0];if(payload?.csrf)csrf=payload.csrf;return{status:statusCode,...payload}}
 const add=async data=>call('members','POST',await withEmailCode(call,data,inbox));
 assert.equal((await call('gis/scope')).status,401);
 assert.equal((await call('status')).setupRequired,true);
 let setup=await call('setup','POST',{name:'Agridoot Cloud',phone:'9111111111',password:'654321'});assert.equal(setup.status,201);
 assert.equal((await call('state')).nodes.length,1);
 let ngo=await add({name:'Cloud NGO',phone:'9222222222',contactName:'Riya Singh',email:'riya@example.org'});assert.equal(ngo.status,201);
 let otherCookie=cookie,otherCsrf=csrf;cookie='';csrf='';
 let activated=await call('activate','POST',{token:ngo.activationToken,password:'123456'});assert.equal(activated.status,200);assert.equal(activated.user.role,1);assert.equal(activated.user.email,'riya@example.org');assert.equal(activated.user.contactName,'Riya Singh');
 assert.equal((await call('state')).nodes.length,1);
 cookie='';csrf='';assert.equal((await call('login','POST',{login:ngo.member.code.toLowerCase(),password:'123456'})).status,200);
 cookie=otherCookie;csrf=otherCsrf;assert.equal((await call('state')).nodes.length,2);
 cookie='';csrf='';
 await call('login','POST',{login:ngo.member.code,password:'123456'});
 const fpo=await add({name:'Cloud FPO',phone:'9333333333',...{contactName:'Riya Singh',email:'riya@example.org'}});
 assert.equal(fpo.status,201);
 await call('activate','POST',{token:fpo.activationToken,password:'123456'});
 for(const [accountType,phone,role] of [['crp','9444444444',3],['farmer','9555555555',4]]){
  const result=await add({name:'Cloud '+accountType,phone,accountType,...(role===4?{village:'Rampur'}:{contactName:'Riya Singh',email:'riya@example.org'})});
  assert.equal(result.status,201);
  const scope=await call('gis/scope/'+result.member.id);
  assert.equal(scope.status,role===4?200:403);
  if(role===4)assert.deepEqual(scope.farmerIds,[result.member.id]);
  assert.equal(result.member.role,role);
  assert.equal(role===4?result.member.village:result.member.email,role===4?'Rampur':'riya@example.org');
  assert.equal(result.member.parent,fpo.member.id);
 }

});

test('standalone cloud server serves the site and API',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'agridoot-cloud-server-'));
 process.env.TURSO_DATABASE_URL='file:'+join(dir,'render-test.sqlite').replaceAll('\\','/');
 delete process.env.TURSO_AUTH_TOKEN;
 const {createAppServer}=await import('../cloud-server.mjs?test='+Date.now());
 const server=createAppServer();
 await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const home=await fetch(base+'/');assert.equal(home.status,200);assert.match(await home.text(),/Agridoot/i);
  const status=await fetch(base+'/api/status');assert.equal(status.status,200);assert.equal((await status.json()).setupRequired,true);
 }finally{await new Promise(resolve=>server.close(resolve))}
});
