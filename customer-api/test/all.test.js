// All requests target a local server. Supply a mock reader even for "production".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { constants, generateKeyPairSync, publicEncrypt, randomBytes } from 'node:crypto';
import { demoSource } from '../demo.js';
import { orderSource } from '../firebase.js';
import { service } from '../http.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const token = randomBytes(32).toString('base64url');
const lookupToken = randomBytes(32).toString('base64url');
const productionRoutes = ['/all', '/api/v1/customers/all'];
const testRoutes = ['/test/all', '/api/v1/test/customers/all'];
const paths = ['showOrders', 'shows', 'years/2027/showOrders', 'years/2027/shows'];

function encrypt(year, key, phone = '+61491570006') {
  return publicEncrypt({
    key: publicKey, oaepHash: 'sha256', padding: constants.RSA_PKCS1_OAEP_PADDING,
    oaepLabel: Buffer.from(`show-order-phone:v1:${year}:${key}`),
  }, Buffer.from(phone)).toString('base64');
}

async function fixture(t, records = {}, allToken = token) {
  const reads = [];
  const source = orderSource(privateKey, async path => {
    reads.push(path);
    assert.ok(paths.includes(path), 'Only the four seasonal nodes are needed for export');
    const node = records[path];
    if (node instanceof Error) throw node;
    return node ?? null;
  });
  const api = service({ source, demo: demoSource(privateKey), token:lookupToken, allToken });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  t.after(() => { api.closeAllConnections(); api.close(); });
  const base = 'http://127.0.0.1:' + api.address().port;
  async function get(path, headers = {}) {
    const res = await fetch(base + path, {
      method: 'GET', redirect: 'error', headers: { Authorization: 'Bearer ' + token, ...headers },
    });
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    return { status: res.status, data: await res.json() };
  }
  return { get, reads };
}

function checkTotals(data, counts, withPhone) {
  const orders = data.customers.flatMap(c => c.orders);
  assert.equal(data.customerGroupCount, data.customers.length);
  assert.equal(data.orderCount, orders.length);
  assert.equal(new Set(orders.map(o => o.orderKey)).size, orders.length);
  assert.deepEqual(data.ordersByYear, counts);
  for (const [year, count] of Object.entries(counts)) {
    assert.equal(orders.filter(o => o.year === Number(year)).length, count);
  }
  assert.equal(data.ordersWithPhone, withPhone);
  assert.equal(data.ordersWithoutPhone, orders.length - withPhone);
  assert.equal(orders.filter(o => o.customerPhone).length, withPhone);
  for (const c of data.customers) {
    assert.equal(c.orderCount, c.orders.length);
    assert.ok(c.orderCount > 0 && c.matchBasis);
    for (const field of ['customerId', 'name', 'email', 'phone']) assert.ok(Object.hasOwn(c, field), field);
  }
  for (const row of orders) {
    for (const field of ['customerName', 'customerEmail', 'customerPhone', 'salesperson', 'dealerConfirm']) {
      assert.ok(Object.hasOwn(row, field), field);
    }
  }
  assert.doesNotMatch(JSON.stringify(data), /customerPhoneSealedV1|orderAttachments|salespersonOrderComments|PRIVATE_MARKER/);
  return orders;
}

test('all four exports reject unauthorised and browser requests before any production read', async t => {
  const { get, reads } = await fixture(t);
  for (const route of [...productionRoutes, ...testRoutes]) {
    for (const [headers, status] of [
      [{ Authorization: '' }, 401],
      [{ Authorization: 'Bearer ' + randomBytes(32).toString('base64url') }, 401],
      [{ Origin: 'https://example.invalid' }, 403],
    ]) {
      const result = await get(route, headers);
      assert.equal(result.status, status);
      assert.deepEqual(Object.keys(result.data), ['error']);
    }
  }
  assert.deepEqual(reads, []);
});

test('a separate export credential excludes callers holding only the lookup credential', async t => {
  assert.throws(() => service({ token:lookupToken }));
  assert.throws(() => service({ token:lookupToken, allToken:lookupToken }));
  const { get, reads } = await fixture(t);
  for (const route of [...productionRoutes, ...testRoutes]) {
    assert.equal((await get(route, { Authorization: 'Bearer ' + lookupToken })).status, 401);
  }
  assert.deepEqual(reads, []);
  const { status, data } = await get('/all');
  assert.equal(status, 200);
  checkTotals(data, { 2026: 0, 2027: 0 }, 0);
});

test('both test routes return all five demo orders, including the uncontacted order, without production reads', async t => {
  const { get, reads } = await fixture(t);
  for (const route of testRoutes) {
    const { status, data } = await get(route);
    assert.equal(status, 200);
    assert.equal(data.environment, 'test');
    const contract = JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'));
    assert.deepEqual(data, contract.paths['/test/all'].get.responses['200'].content['application/json'].example);
    const orders = checkTotals(data, { 2026: 2, 2027: 3 }, 4);
    assert.equal(data.customerGroupCount, 4);
    const alex = data.customers.find(c => c.customerId === 'C-001');
    assert.equal(alex.orderCount, 2);
    assert.equal(alex.phone, '+61491570006');
    assert.equal(alex.email, 'alex@example.com');
    const original = alex.orders.find(o => o.orderId === 'ORD-101');
    const transfer = alex.orders.find(o => o.orderId === 'ORD-201');
    assert.equal(original.showName, 'Demo Melbourne Show 2026');
    assert.equal(original.orderStatusId, 'cancellation');
    assert.equal(original.chassisNumber, null);
    assert.equal(original.handoverDealer, 'Geelong');
    assert.equal(original.depositReceivedAsEnteredAUD, null);
    assert.equal(transfer.showName, 'Demo Melbourne Show 2027');
    assert.equal(transfer.chassisNumber, 'DEMO-CH-001');
    assert.equal(transfer.contractValueAUD, 89500);
    assert.equal(transfer.depositReceivedAsEnteredAUD, 3000);
    assert.equal(transfer.expectedHandoverDate, '2027-03-12');
    assert.deepEqual(data.customers.filter(c => c.phone === '+61491570007').map(c => c.customerId).sort(),
      ['C-002', 'C-003']);
    const legacy = orders.find(o => o.orderId === 'ORD-203');
    assert.equal(legacy.customerName, 'No Phone');
    assert.equal(legacy.customerPhone, null);
    assert.equal(legacy.customerEmail, null);
  }
  assert.deepEqual(reads, []);
});

test('production aliases keep over 100 orders per customer and preserve order-level fields across seasons', async t => {
  const bulk = {};
  for (let i = 0; i < 105; i++) {
    const key = 'sale-' + i;
    bulk[key] = {
      showId: 'S1', customerId: 'X', customerName: 'Example', customerEmail: 'sale@example.com',
      customerPhoneSealedV1: encrypt(2026, key), salesperson: 'Staff', dealerConfirm: false,
      orderType: 'New Order', chassisNumber: 'PRIVATE_MARKER', orderAttachments: ['PRIVATE_MARKER'],
      salespersonOrderComments: 'PRIVATE_MARKER', paymentMethod: 'PRIVATE_MARKER',
    };
  }
  const { get, reads } = await fixture(t, {
    showOrders: bulk, shows: { S1: { name: 'First season' } },
    'years/2027/showOrders': {
      'sale-0': {
        showId: 'S1', customerId: 'X', customerName: 'Example', customerEmail: 'sale@example.com',
        customerPhoneSealedV1: encrypt(2027, 'sale-0'), salesperson: 'Staff 2', dealerConfirm: true,
      },
    },
    'years/2027/shows': { S1: { name: 'Second season' } },
  });
  for (const route of productionRoutes) {
    const { status, data } = await get(route);
    assert.equal(status, 200);
    assert.equal(data.environment, 'production');
    const orders = checkTotals(data, { 2026: 105, 2027: 1 }, 106);
    assert.equal(data.customerGroupCount, 1);
    assert.equal(data.customers[0].customerId, 'X');
    const original = orders.find(o => o.orderKey === '2026/sale-0');
    const next = orders.find(o => o.orderKey === '2027/sale-0');
    assert.equal(original.showName, 'First season');
    assert.equal(original.customerPhone, '+61491570006');
    assert.equal(original.customerEmail, 'sale@example.com');
    assert.equal(original.salesperson, 'Staff');
    assert.equal(original.dealerConfirm, false);
    assert.equal(next.showName, 'Second season');
    assert.equal(next.salesperson, 'Staff 2');
    assert.equal(next.dealerConfirm, true);
  }
  assert.deepEqual(new Set(reads), new Set(paths));
});

test('missing names, repeated names and shared numbers do not collapse unrelated customers', async t => {
  const records = {
    a: { customerName: 'Same Name' }, b: { customerName: 'Same Name' },
    c: { model: 'SRC17' }, d: { model: 'SRC17' },
    e: { customerName: 'Same Name', customerEmail: 'e@example.com', customerPhoneSealedV1: encrypt(2026, 'e') },
    f: { customerName: 'Same Name', customerEmail: 'f@example.com', customerPhoneSealedV1: encrypt(2026, 'f') },
  };
  const { get } = await fixture(t, { showOrders: records });
  const { status, data } = await get('/all');
  assert.equal(status, 200);
  const orders = checkTotals(data, { 2026: 6, 2027: 0 }, 2);
  assert.equal(data.customerGroupCount, 6);
  assert.equal(orders.filter(o => o.customerName === null).length, 2);
  assert.equal(orders.filter(o => o.customerName === 'Same Name').length, 4);
  assert.equal(orders.filter(o => o.customerPhone === '+61491570006').length, 2);
});

test('a full contact match spans years while unreadable records remain present and unmerged', async t => {
  const contact = { customerName: 'Demo Customer', customerEmail: 'demo@example.com', showId: 'S' };
  const records = {
    showOrders: {
      a: { ...contact, customerPhoneSealedV1: encrypt(2026, 'a'), date: '2026-06-01' },
      b: { ...contact, customerPhoneSealedV1: encrypt(2026, 'a') }, // copied to a different key
    },
    'years/2027/showOrders': {
      a: { ...contact, customerName: 'Demo  Customer', customerEmail: 'DEMO@example.com',
        customerPhoneSealedV1: encrypt(2027, 'a'), date: '2027-02-12' },
    },
    'years/2027/shows': { recordKey: { id: 'S', name: 'Second year' } },
  };
  const { get } = await fixture(t, records);
  const { status, data } = await get('/all');
  assert.equal(status, 200);
  checkTotals(data, { 2026: 2, 2027: 1 }, 2);
  assert.equal(data.customerGroupCount, 2);
  assert.equal(data.unreadablePhoneCount, 1);
  const match = data.customers.find(c => c.matchBasis === 'phoneNameEmail');
  assert.deepEqual(match.orders.map(o => o.orderKey), ['2027/a', '2026/a']);
  assert.equal(match.orders[0].showName, 'Second year');
  const bad = data.customers.find(c => c.matchBasis === 'singleOrder');
  assert.equal(bad.phone, null);
  assert.equal(bad.orders[0].customerPhone, null);
  assert.equal(bad.orders[0].phoneStatus, 'unreadable');
  delete records.showOrders.b;
  const refreshed = await get('/all');
  checkTotals(refreshed.data, { 2026: 1, 2027: 1 }, 2);
  assert.equal(refreshed.data.unreadablePhoneCount, 0);
});

test('a failed seasonal read never returns a partial export or upstream details', async t => {
  const { get } = await fixture(t, {
    showOrders: { a: { customerName: 'PRIVATE_MARKER' } },
    'years/2027/showOrders': new Error('PRIVATE_MARKER'),
  });
  const { status, data } = await get('/all');
  assert.equal(status, 503);
  assert.deepEqual(Object.keys(data), ['error']);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE_MARKER/);
});
