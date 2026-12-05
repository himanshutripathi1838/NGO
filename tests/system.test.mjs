import {testMailbox,withEmailCode} from './mailbox.mjs';
const inbox=testMailbox();
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';

test('Agridoot real-account workflow and authorization',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'agridoot-test-')),dbPath=join(dir,'test.sqlite');let now=Date.now(),app=createApp({dbPath,port:0,clock:()=>now});await app.listen();let origin=`http://127.0.0.1:${app.server.address().port}`;
 const password='Test-only-password-2026!';
 function client(){return{cookie:'',csrf:'',async call(path,method='GET',data,headers={}){let r=await fetch(origin+'/api/'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:this.cookie,'X-CSRF-Token':this.csrf,...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});let d=await r.json();let c=r.headers.get('set-cookie');if(c)this.cookie=c.split(';')[0];if(d.csrf)this.csrf=d.csrf;return{status:r.status,...d}}}}
 const admin=client(),anonymous=client();let ngo,otherNgo,fpo,otherFpo,crp,otherCrp,farmer,otherFarmer,record;
 async function child(parent,name,phone){let added=await parent.call('members','POST',await withEmailCode(parent.call.bind(parent),{name,phone,...(parent.user?.role===3?{village:'Rampur'}:{contactName:'Riya Singh',email:'riya@example.org'}),role:0,parent:'forged'},inbox));assert.equal(added.status,201);let c=client(),activated=await c.call('activate','POST',{token:added.activationToken,password});assert.equal(activated.status,200);c.user=activated.user;c.activationToken=added.activationToken;return c}
 try{
 await t.test('setup is one-time, anonymous access denied, CSRF enforced',async()=>{assert.equal((await anonymous.call('state')).status,401);let s=await admin.call('setup','POST',{name:'Agridoot',phone:'9000000000',password});assert.equal(s.status,201);assert.equal(s.user.role,0);assert.equal((await admin.call('setup','POST',{name:'Other',phone:'9000000001',password})).status,409);assert.equal((await admin.call('members','POST',{name:'Blocked',phone:'9000000002'},{'X-CSRF-Token':''})).status,403);assert.equal((await admin.call('members','POST',{name:'Blocked',phone:'9000000002'},{Origin:'http://evil.invalid'})).status,403)});
 await t.test('each direct parent creates only the next role and unique code',async()=>{ngo=await child(admin,'Smridhi','9000000001');otherNgo=await child(admin,'Other NGO','9000000002');fpo=await child(ngo,'Ramnagar','9000000003');otherFpo=await child(ngo,'Gangev','9000000004');crp=await child(fpo,'Suresh','9000000005');otherCrp=await child(fpo,'Ramesh','9000000006');farmer=await child(crp,'Rakesh','9000000007');otherFarmer=await child(otherCrp,'Rahul','9000000008');assert.deepEqual([ngo.user.role,fpo.user.role,crp.user.role,farmer.user.role],[1,2,3,4]);let s=await admin.call('state');assert.equal(new Set(s.nodes.map(n=>n.code)).size,s.nodes.length);assert.ok(s.nodes.every(n=>!('password_hash'in n)));assert.equal((await farmer.call('members','POST',{name:'Illegal',phone:'9000000099'})).status,403);assert.equal((await anonymous.call('activate','POST',{token:farmer.activationToken,password})).status,400)});
 await t.test('new NGOs require contact details and retain them after activation',async()=>{
  const basic={name:'Test NGO',phone:'9000000091'};
  for(const extra of [{email:'team@example.org'},{contactName:'Riya'},{contactName:'Riya',email:'invalid'}]){
   assert.equal((await admin.call('members','POST',{...basic,...extra})).status,400);
  }
  const saved=(await admin.call('state')).nodes.find(n=>n.id===ngo.user.id);
  assert.equal(saved.contactName,'Riya Singh');
  assert.equal(saved.email,'riya@example.org');
 });
 await t.test('FPO and CRP require a contact; direct and CRP farmers require a village',async()=>{
  const basic={name:'New member',phone:'9000000091'};
  for(const parent of [ngo,fpo]){
   assert.equal((await parent.call('members','POST',{...basic,email:'hello@example.org'})).status,400);
   assert.equal((await parent.call('members','POST',{...basic,contactName:'Riya'})).status,400);
  }
  for(const parent of [fpo,crp]){
   const fields=parent===fpo?{accountType:'farmer'}:{};
   assert.equal((await parent.call('members','POST',{...basic,...fields,village:'  '})).status,400);
  }
  assert.equal(farmer.user.village,'Rampur');
  assert.equal(fpo.user.email,'riya@example.org');
  assert.equal(crp.user.contactName,'Riya Singh');
 });
 await t.test('email verification precedes account creation and binds recipient, expiry and attempts',async()=>{
  const details={name:'Pending NGO',phone:'9000000071',contactName:'Test',email:'otp@example.org'};
  const send=()=>admin.call('members/email-code','POST',details);
  const create=extra=>admin.call('members','POST',{...details,...extra});
  assert.equal((await create({})).status,400);
  const first=await send();
  assert.ok(first.challenge);
  assert.equal((await send()).status,429);
  const otp=inbox.get(details.email);
  const proof={otp,challenge:first.challenge};
  assert.equal((await create({...proof,email:'other@example.org'})).status,400);
  for(let i=0;i<5;i++)assert.equal((await create({...proof,otp:otp==='000000'?'000001':'000000'})).status,400);
  assert.equal((await create(proof)).status,400);
  now+=61000;
  const expired=await send();
  now+=600001;
  assert.equal((await create({otp:inbox.get(details.email),challenge:expired.challenge})).status,400);
  assert.ok(!(await admin.call('state')).nodes.some(n=>n.phone===details.phone));
  const last=await send();
  const final={otp:inbox.get(details.email),challenge:last.challenge};
  const created=await create(final);
  assert.equal(created.status,201);
  assert.equal((await admin.call('members/'+created.member.id,'DELETE',{})).status,200);
  assert.equal((await create(final)).status,400);
 });
 await t.test('GIS scope follows the authenticated branch for every role',async()=>{
  const route = 'gis/scope';
  const target = route+'/'+farmer.user.id;
  assert.equal((await anonymous.call(route)).status,401);
  for(const allowed of [admin,ngo,fpo,crp,farmer]){
   assert.deepEqual((await allowed.call(target)).farmerIds,[farmer.user.id]);
  }
  for(const outside of [otherNgo,otherFpo,otherCrp,otherFarmer]){
   assert.equal((await outside.call(target)).status,403);
  }
  assert.deepEqual((await otherNgo.call(route+'?ngo_id='+ngo.user.id)).farmerIds,[]);
  assert.deepEqual((await crp.call(route)).farmerIds,[farmer.user.id]);
  assert.equal((await ngo.call(route+'/'+crp.user.id)).status,403);
 });
 await t.test('only Super Admin can submit GIS CSV files',async()=>{
   assert.equal((await anonymous.call('gis/import','POST',{})).status,401);
   for(const c of [ngo,fpo,crp,farmer])assert.equal((await c.call('gis/import','POST',{})).status,403);
 });
 await t.test('mobile number is unique while duplicate names are allowed',async()=>{assert.equal((await admin.call('members','POST',{name:'Different name',phone:'9000000001'})).status,409);let sameName=await admin.call('members','POST',await withEmailCode(admin.call.bind(admin),{name:'Smridhi',phone:'9000000098',contactName:'Riya Singh',email:'riya@example.org'},inbox));assert.equal(sameName.status,201);assert.equal((await admin.call('members/'+sameName.member.id,'DELETE',{})).status,200)});
 await t.test('account and crop data never crosses sibling branches',async()=>{let ns=await ngo.call('state');assert.ok(!ns.nodes.some(n=>n.id===otherNgo.user.id));let fs=await fpo.call('state');assert.ok(!fs.nodes.some(n=>n.id===otherFpo.user.id));let cs=await crp.call('state');assert.ok(!cs.nodes.some(n=>n.id===otherFarmer.user.id));assert.equal((await farmer.call('state')).nodes.length,1);assert.equal((await otherFpo.call('members/'+crp.user.id+'/invite','POST',{})).status,403)});
 let data={crop:'Wheat',season:'Rabi',year:2026,area:2,area_unit:'acre',output:null,output_unit:'quintal',inputs:[{item:'Seeds',quantity:20,unit:'kg',amount:2000.25,date:'2026-10-13'},{item:'Fertilizer',quantity:1,unit:'bag',amount:1500,date:'2026-10-13'}]};
 await t.test('FPO can mix direct farmers with CRP branches',async()=>{
  const details={name:'Direct Farmer',village:'Rampur',phone:'9000000083',accountType:'farmer'};
  assert.equal((await ngo.call('members','POST',details)).status,400);
  assert.equal((await fpo.call('members','POST',{...details,accountType:'ngo'})).status,400);
  const added=await fpo.call('members','POST',details);
  assert.equal(added.status,201);
  assert.deepEqual((await fpo.call('gis/scope/'+added.member.id)).farmerIds,[added.member.id]);
  assert.equal((await crp.call('gis/scope/'+added.member.id)).status,403);
  assert.equal(added.member.parent,fpo.user.id);
  assert.match(added.member.code,/^FARMER-/);
  const direct=client();
  assert.equal((await direct.call('activate','POST',{token:added.activationToken,password})).user.role,4);
  const saved=await direct.call('crops','POST',data);
  assert.equal(saved.status,201);
  for(const parent of [admin,ngo,fpo]){
   const scope=await parent.call('state');
   assert.ok(scope.nodes.some(n=>n.id===farmer.user.id));
   assert.equal(scope.nodes.filter(n=>n.id===added.member.id).length,1);
   assert.equal(scope.crops.filter(c=>c.id===saved.record.id).length,1);
  }
  for(const outside of [crp,otherCrp,otherFpo,otherNgo]){
   const scope=await outside.call('state');
   assert.ok(!scope.nodes.some(n=>n.id===added.member.id));
   assert.ok(!scope.crops.some(c=>c.id===saved.record.id));
  }
  assert.equal((await fpo.call('members/'+added.member.id,'DELETE',{})).status,200);
 });
 await t.test('farmer writes itemized crops; parent reads, sibling denied',async()=>{let r=await farmer.call('crops','POST',data);assert.equal(r.status,201);record=r.record;assert.equal(record.output,null);assert.equal(record.inputs.reduce((s,i)=>s+i.amount,0),3500.25);for(let c of [crp,fpo,ngo,admin])assert.equal((await c.call('crops/'+record.id)).status,200);for(let c of [otherFarmer,otherCrp,otherFpo,otherNgo]){assert.equal((await c.call('crops/'+record.id)).status,404);assert.equal((await c.call('crops/'+record.id,'PATCH',{...data,version:1})).status,403)}assert.equal((await ngo.call('crops/'+record.id,'PATCH',{...data,version:1})).status,403)});
 await t.test('assigned CRP can edit; stale versions and invalid values rejected',async()=>{let r=await crp.call('crops/'+record.id,'PATCH',{...data,output:40,version:1});assert.equal(r.status,200);assert.equal(r.record.version,2);assert.equal((await farmer.call('crops/'+record.id,'PATCH',{...data,version:1})).status,409);assert.equal((await farmer.call('crops','POST',{...data,area:-1})).status,400);assert.equal((await farmer.call('crops','POST',{...data,inputs:[{...data.inputs[0],amount:-5}]})).status,400);assert.equal((await farmer.call('crops','POST',{...data,farmer_id:otherFarmer.user.id})).status,403);assert.equal((await farmer.call('crops','POST',{...data,inputs:[{...data.inputs[0],date:'2026-02-30'}]})).status,400);let totals=await ngo.call('state');assert.equal(totals.crops.length,1);assert.equal(totals.crops[0].output,40);assert.equal(totals.crops[0].inputs.reduce((s,i)=>s+i.amount,0),3500.25)});
 await t.test('farmer registration uses only active CRP codes; no role escalation',async()=>{let c=client(),r=await c.call('register','POST',{name:'Self registered',village:'Rampur',phone:'9000000009',referral:crp.user.code,password,role:0});assert.equal(r.status,201);assert.equal(r.user.role,4);assert.equal(r.user.parent,crp.user.id);assert.equal(r.user.village,'Rampur');assert.equal((await c.call('register','POST',{name:'Wrong code',phone:'9000000010',referral:fpo.user.code,password})).status,400);assert.equal((await c.call('register','POST',{name:'Duplicate',phone:'9000000009',referral:crp.user.code,password})).status,409)});
 await t.test('profile updates name without password but protects login mobile',async()=>{let before=await ngo.call('state'),version=before.user.version;assert.equal((await ngo.call('profile','PATCH',{name:'Smridhi Updated',phone:before.user.phone,version})).status,200);let after=await ngo.call('state');assert.equal(after.user.name,'Smridhi Updated');assert.equal(after.user.phone,before.user.phone);assert.equal(after.user.version,version+1);assert.equal((await ngo.call('profile','PATCH',{name:'Phone takeover',phone:'9000000011',version:after.user.version})).status,403);assert.equal((await ngo.call('profile','PATCH',{name:'Stale edit',phone:before.user.phone,version})).status,409)});
 await t.test('deactivating branch revokes descendant sessions and blocks login',async()=>{assert.equal((await fpo.call('members/'+crp.user.id+'/status','POST',{active:false})).status,200);assert.equal((await farmer.call('state')).status,401);assert.equal((await farmer.call('login','POST',{phone:'9000000007',password})).status,401);assert.equal((await fpo.call('members/'+crp.user.id+'/status','POST',{active:true})).status,200);assert.equal((await farmer.call('login','POST',{phone:'9000000007',password})).status,200);assert.equal((await crp.call('login','POST',{phone:'9000000005',password})).status,200)});
 await t.test('only direct parent can permanently delete a complete branch',async()=>{assert.equal((await ngo.call('members/'+otherNgo.user.id,'DELETE',{})).status,403);let branchRemoved=await fpo.call('members/'+otherCrp.user.id,'DELETE',{});assert.equal(branchRemoved.status,200);assert.equal(branchRemoved.deleted.members,2);assert.equal((await otherCrp.call('state')).status,401);let fpoRemoved=await ngo.call('members/'+otherFpo.user.id,'DELETE',{});assert.equal(fpoRemoved.status,200);assert.equal((await otherFpo.call('state')).status,401);let removed=await admin.call('members/'+otherNgo.user.id,'DELETE',{});assert.equal(removed.status,200);let state=await admin.call('state');assert.ok(!state.nodes.some(n=>n.id===otherNgo.user.id||n.id===otherFpo.user.id||n.id===otherCrp.user.id));assert.equal((await otherNgo.call('state')).status,401)});
 await t.test('six-character password works, shorter password fails, and sessions are revoked',async()=>{let another=client();assert.equal((await another.call('login','POST',{phone:'9000000007',password})).status,200);assert.equal((await farmer.call('password','POST',{current:password,password:'12345'})).status,400);assert.equal((await farmer.call('password','POST',{current:password,password:'654321'})).status,200);assert.equal((await another.call('state')).status,401);let fresh=client();assert.equal((await fresh.call('login','POST',{phone:'9000000007',password:'654321'})).status,200);let old=farmer.cookie;assert.equal((await farmer.call('logout','POST',{})).status,200);farmer.cookie=old;assert.equal((await farmer.call('state')).status,401)});
 await t.test('sessions expire and database survives restart',async()=>{await app.close();app=createApp({dbPath,port:0,clock:()=>now});await app.listen();origin=`http://127.0.0.1:${app.server.address().port}`;assert.equal((await admin.call('status')).setupRequired,false);assert.equal((await admin.call('state')).crops[0].output,40);now+=9*3600e3;assert.equal((await admin.call('state')).status,401);assert.equal((await admin.call('login','POST',{phone:'9000000000',password})).status,200)});
 }finally{await app.close();rmSync(dir,{recursive:true,force:true})}
});
