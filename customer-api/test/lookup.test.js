import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { generateKeyPairSync, randomBytes, publicEncrypt } from 'node:crypto';
import { lookup, normalizePhone } from '../lookup.js';
import { demoSource } from '../demo.js';
import { orderSource } from '../firebase.js';
import { route, testRoute, service } from '../http.js';

const {privateKey,publicKey} = generateKeyPairSync('rsa',{modulusLength:2048});
const demo = demoSource(privateKey);
const token = randomBytes(32).toString('base64url');
const phone = '0491 570 006';
const mockOrder = (year, key, number=phone) => ({
  customerName:'Alex Example', customerEmail:'Alex@example.com',
  orderType:'New Order', chassisNumber:'hidden', orderAttachments:['private'], salespersonOrderComments:'private',
  customerPhoneSealedV1:publicEncrypt({key:publicKey,oaepHash:'sha256',
    oaepLabel:Buffer.from('show-order-phone:v1:'+year+':'+key)},Buffer.from(normalizePhone(number))).toString('base64')
});

test('year-specific show details, cancellation and deposit with no payment inference',async () => {
  const r=await lookup(demo,{phone:'+61 491 570 006'});
  assert.equal(r.orderCount,2);
  const [a,b]=r.orders;
  assert.equal(a.showName,'Demo Melbourne Show 2027');
  assert.equal(a.chassisNumber,'DEMO-CH-001');
  assert.equal(a.depositReceivedAsEnteredAUD,3000);
  assert.equal(b.showName,'Demo Melbourne Show 2026');
  assert.equal(b.depositReceivedAsEnteredAUD,null);
  assert.equal(b.orderStatusId,'cancellation');
  assert.equal(b.handoverDealer,'Geelong');
});
test('same contact across seasons without CRM IDs, edit, clear and delete', async () => {
  const root={showOrders:{a:mockOrder(2026,'a')},'years/2027/showOrders':{a:mockOrder(2027,'a')}};
  const source=orderSource(privateKey,async p=>root[p]);
  const r=await lookup(source,{phone});
  assert.equal(r.matchBasis,'phoneNameEmail');
  assert.deepEqual(r.orders.map(o=>o.orderKey),['2027/a','2026/a']);
  assert.equal(r.orders[0].chassisNumber,null);
  assert.equal(JSON.stringify(r).includes('private'),false);
  const row=root.showOrders.a;
  row.customerEmail='other@example.org';
  await assert.rejects(lookup(source,{phone}),{status:409});
  assert.equal((await lookup(source,{phone,email:'other@example.org'})).orderCount,1);
  row.customerPhoneSealedV1=mockOrder(2026,'a','0491570008').customerPhoneSealedV1;
  assert.equal((await lookup(source,{phone})).orderCount,1);
  assert.equal((await lookup(source,{phone:'0491570008'})).orderCount,1);
  delete row.customerPhoneSealedV1;
  await assert.rejects(lookup(source,{phone:'0491570008'}),{status:404});
  delete root['years/2027/showOrders'].a;
  await assert.rejects(lookup(source,{phone}),{status:404});
});
test('undecryptable or copied data cannot silently produce a partial result',async () => {
  const read=async p=> p==='showOrders'?{different:mockOrder(2026,'key')}:null;
  await assert.rejects(lookup(orderSource(privateKey,read),{phone}),{status:503});
});
test('shared phone is ambiguous until an additional matching reference is provided',async () => {
  const phone='0491570007';
  await assert.rejects(lookup(demo,{phone}),{status:409});
  assert.equal((await lookup(demo,{phone,email:'LEE@EXAMPLE.COM'})).customer.customerId,'C-003');
  assert.equal((await lookup(demo,{phone,customerId:'C-002'})).orders[0].orderId,'ORD-102');
  await assert.rejects(lookup(demo,{phone,customerId:'C-001'}),{status:404});
});
test('unknown fields and malformed searches never initiate a read', async () => {
  for (const body of [{phone:'123'}, {phone:491570006},{phone,all:true},{phone,customerId:[]},{phone,email:''}]) {
    await assert.rejects(lookup({},body),{status:400});
  }
});
async function fixture(t, options={}) {
  let reads = 0;
  const source = orderSource(privateKey,async ()=>{reads++;return null;});
  const api = service({source,demo,token,allToken:randomBytes(32).toString('base64url'),...options});
  api.listen(0,'127.0.0.1');
  await once(api,'listening');
  t.after(()=>{ api.closeAllConnections(); api.close(); });
  const base='http://127.0.0.1:'+api.address().port;
  const call=(path=route,body={phone},extra={})=>fetch(base+path,{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...extra},
    body:typeof body==='string'?body:JSON.stringify(body)
  });
  return {base,call,reads:()=>reads};
}
test('auth, request size, no URL phone, no browser token and no data disclosure',async t=>{
  const {call,reads}=await fixture(t);
  assert.equal((await call(route,undefined,{Authorization:''})).status,401);
  assert.equal((await call(testRoute,undefined,{Authorization:'Bearer bad'})).status,401);
  assert.equal((await call(route,undefined,{Origin:'https://example.org'})).status,403);
  assert.equal((await call(route+'?phone=invalid')).status,404);
  assert.equal((await call(route,undefined,{'Content-Type':'text/html'})).status,415);
  assert.equal((await call(route,'{')).status,400);
  assert.equal((await call(route,'x'.repeat(2100))).status,413);
  assert.equal(reads(),0);
});
test('test route agrees with the published contract and never queries the live source',async t=>{
  const {call,base,reads}=await fixture(t);
  const spec=await (await fetch(base+'/openapi.json')).json();
  const r=await call(testRoute);
  assert.equal(r.status,200);
  assert.ok(r.headers.get('cache-control').includes('no-store'));
  assert.deepEqual(await r.json(),spec.paths[testRoute].post.responses['200'].content['application/json'].example);
  assert.deepEqual(await (await call(testRoute,{phone:'0491570007'})).json(),{error:'AMBIGUOUS_PHONE'});
  assert.equal(reads(),0);
  assert.equal((await call()).status,404);
  assert.equal(reads(),2);
});
test('no credential, rate limit and upstream failure', async t=>{
  assert.throws(()=>service({source:demo}));
  assert.throws(()=>service({token:'short'}));
  const {call}=await fixture(t,{limit:1,source:{orders:()=>{throw Error('private');}}});
  const r=await call();
  assert.equal(r.status,503);
  assert.deepEqual(await r.json(),{error:'SOURCE_UNAVAILABLE'});
  assert.equal((await call()).status,429);
});
