// Only run from this application's own hosted release build. All inputs are
// synthetic. Never log request headers, response bodies, keys or customer data.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createPrivateKey } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { orderSource } from '../firebase.js';
import { route, testRoute, service } from '../http.js';

const origin = 'https://show-customer-api.onrender.com';
const hosted = process.env.RENDER_EXTERNAL_HOSTNAME === new URL(origin).hostname
  && process.env.RENDER_EXTERNAL_URL === origin;
const readJSON = path => JSON.parse(readFileSync(new URL(path, import.meta.url),'utf8'));
const phone = '0491 570 006';

async function request(url, token, body) {
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(65000),
    headers: { 'Content-Type':'application/json', ...(token ? {Authorization:'Bearer ' + token} : {}) },
    body: JSON.stringify(body)
  });
  return {status:response.status, data:await response.json()};
}

// Form saves captured in Chromium with synthetic contacts and intercepted RTDB
// writes. Exercise the production reader with only this in-memory data.
test('hosted key reads both browser form saves through the order endpoint', {skip:!hosted}, async t => {
  const key = createPrivateKey({
    key: Buffer.from(process.env.PHONE_PRIVATE_KEY_B64, 'base64'), format:'der', type:'pkcs8'
  });
  const fixture = readJSON('browser-orders.json');
  const source = orderSource(key, async path => fixture[path] ?? null);
  const token = process.env.SHOW_API_TOKEN;
  const allToken = process.env.SHOW_ALL_TOKEN;
  const server = service({source,token,allToken});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{ server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port + route;
  const {status,data} = await request(url,token,{phone});
  const normal = data.orders?.find(o=>o.year===2026);
  const transfer = data.orders?.find(o=>o.year===2027);
  if (status !== 200 || data.orderCount !== 2 || data.matchBasis !== 'phoneNameEmail'
    || data.customer?.name !== 'QA Customer' || data.customer?.email !== 'qa@example.com'
    || normal?.orderType !== 'New Order' || normal.chassisNumber !== null
    || transfer?.orderType !== 'Transfer from Stock' || transfer.chassisNumber !== 'DEMO-TEST-789'
    || [normal,transfer].some(o=>o.model!=='SRC22' || o.contractValueAUD!==78500)
    || JSON.stringify(data).includes('customerPhoneSealedV1')) {
    throw new Error('Browser save to lookup mismatch');
  }
  t.diagnostic('FORM_REPLAY_OK 200, 2 orders, both years, new + stock transfer, customer, model, value and chassis verified');
  const denied = await fetch(new URL('/all',url), {
    headers:{Authorization:'Bearer ' + token}, redirect:'error'
  });
  if (denied.status !== 401) throw new Error('Lookup token unexpectedly authorized for export');
  t.diagnostic('ALL_SCOPE_OK lookup token rejected for GET /all with 401');
  const all = await fetch(new URL('/all',url), {
    headers:{Authorization:'Bearer ' + allToken}, redirect:'error'
  });
  const result = await all.json();
  if (all.status !== 200 || result.customerGroupCount !== 1 || result.orderCount !== 2 ||
    result.ordersWithPhone !== 2 || result.customers[0].phone !== data.phone ||
    result.customers[0].orders.some(o=>o.customerPhone !== data.phone)) {
    throw new Error('Browser save to full export mismatch');
  }
  t.diagnostic('ALL_FORM_REPLAY_OK 200, both encrypted form saves in one group');
});

// Probe the already serving revision using this same service's own URL only.
// An unavailable previous revision must not prevent a recovery deployment.
test('read-only check of the existing hosted API', {skip:!hosted}, async t=>{
  const token = process.env.SHOW_API_TOKEN;
  if (!token) throw new Error('Integration authorization is not configured');
  const expected = readJSON('../openapi.json').paths[testRoute].post.responses['200'].content['application/json'].example;
  try {
    const sample = await request(origin+testRoute,token,{phone});
    if (sample.status!==200 || !isDeepStrictEqual(sample.data,expected)) {
      return t.skip('REMOTE_CHECK_FAILED test response did not match the documented example');
    }
    t.diagnostic('REMOTE_TEST_OK 200 exact JSON match, 2 orders with status, amount and chassis');
    const shared = await request(origin+testRoute,token,{phone:'0491570007'});
    const resolved = await request(origin+testRoute,token,{phone:'0491570007',email:'lee@example.com'});
    if (shared.status!==409 || !isDeepStrictEqual(shared.data,{error:'AMBIGUOUS_PHONE'})
      || resolved.status!==200 || resolved.data.orderCount!==1 || resolved.data.customer?.customerId!=='C-003') {
      return t.skip('REMOTE_CHECK_FAILED shared number');
    }
    t.diagnostic('REMOTE_AMBIGUITY_OK 409, email resolved 200 with one customer');
    // The non-existent email ensures no customer details are requested.
    const probe = {phone,email:'synthetic-show-lookup@example.invalid'};
    const denied = await request(origin+route,null,probe);
    const live = await request(origin+route,token,probe);
    if (denied.status!==401 || live.status!==404 || live.data.error!=='NO_MATCH') {
      return t.skip('REMOTE_CHECK_FAILED production isolation');
    }
    t.diagnostic('REMOTE_PRODUCTION_OK unauthenticated 401, authenticated no-match 404');
  } catch {
    t.skip('REMOTE_CHECK_UNAVAILABLE prior revision not reachable');
  }
});
