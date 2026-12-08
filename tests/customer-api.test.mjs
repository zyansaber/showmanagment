import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { customerProfile, lookupHandler } from '../server/customer-api.mjs';
import { sealContact, openContact } from '../server/order-contact.mjs';

const email = 'alex@example.com';
const years = [
  { year: 2026, shows: { old: { id: 'show', name: 'Older show' } }, showOrders: {
    old: { showId: 'show', orderType: 'New Order', customer: { name: 'Alex', email: ' Alex@Example.com ', mobile: '+61 400 000 000' }, chassisNumber: 'stale' },
    other: { salespersonEmail: email, customerName: 'Different person' },
  } },
  { year: 2027, shows: { show: { name: 'Newer show' } }, showOrders: {
    new: { id: 'id2', showId: 'show', customerEmail: email, customerPhone: '02 5550 0000', dealNumber: 0, contractNumber: 'C-1', orderType: 'Transfer from Stock', chassisNumber: 'DEMO-CHASSIS' },
  } },
];

test('one email retains distinct order contacts, transfers, identifiers and same-year show names', () => {
  const item = customerProfile(email, years);
  assert.deepEqual(item.phones, ['02 5550 0000', '+61 400 000 000']);
  assert.equal(item.orders.length, 2);
  const [transfer, normal] = item.orders;
  assert.equal(transfer.showName, 'Newer show');
  assert.equal(transfer.orderNumber, 'id2');
  assert.equal(transfer.dealNumber, 0);
  assert.equal(transfer.contractNumber, 'C-1');
  assert.equal(transfer.chassisNumber, 'DEMO-CHASSIS');
  assert.equal(normal.showName, 'Older show');
  assert.equal(normal.orderId, 'old');
  assert.ok(!Object.hasOwn(normal, 'chassisNumber'));
  assert.equal(customerProfile('unknown@example.com', years), null);
});

test('sealed contacts survive order reads and are bound to the order and season', () => {
  process.env.SHOW_CONTACT_ENCRYPTION_KEY = randomBytes(32).toString('hex');
  const sealed = sealContact({ email, phone: '0001' }, 2027, 'id');
  assert.ok(!sealed.includes(email));
  assert.throws(() => openContact(sealed, 2026, 'id'));
  assert.throws(() => openContact(sealed, 2027, 'other'));
  const data = [{ year: 2027, showOrders: { id: { sealedCustomerContact: sealed, orderType: 'Transfer from Stock' } } }];
  const out = customerProfile(email, data);
  assert.deepEqual(out.phones, ['0001']);
  assert.equal(out.orders[0].chassisNumber, null);
});

test('HTTP authentication, validation, error handling and no-store protection', async t => {
  const key = 'x'.repeat(32);
  let calls = 0;
  let configured = true;
  let unavailable = false;
  const server = createServer(lookupHandler({ apiKey: () => configured ? key : '', read: async year => {
    calls++;
    if (unavailable) throw new Error('offline');
    return years.find(d => d.year === year);
  } }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = (body, token = key, type = 'application/json') => fetch(url, { method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': type }, body });
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await post('{}', 'invalid')).status, 401);
  assert.equal((await post('{}', key, 'text/plain')).status, 415);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post('{"email":false}')).status, 400);
  assert.equal((await post('x'.repeat(2200))).status, 413);
  assert.equal(calls, 0);
  const success = await post('{"email":" Alex@Example.com "}');
  assert.equal(success.status, 200);
  assert.equal(success.headers.get('cache-control'), 'private, no-store');
  assert.equal((await success.json()).orders.length, 2);
  assert.equal((await post('{"email":"other@example.com"}')).status, 404);
  unavailable = true;
  assert.equal((await post(JSON.stringify({ email }))).status, 502);
  configured = false;
  assert.equal((await post('{}')).status, 503);
});
