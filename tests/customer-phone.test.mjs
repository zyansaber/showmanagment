import assert from 'node:assert/strict';
import test from 'node:test';
import { constants, generateKeyPairSync, privateDecrypt } from 'node:crypto';
import { customerPhoneChange, normalizeCustomerPhone } from '../src/lib/customerPhone.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const spki = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const save = (draft, existing = null, key = spki) => customerPhoneChange(draft, existing, 2027, 'ORD-TEST', key);
const decrypt = (ciphertext, year = 2027, id = 'ORD-TEST') => privateDecrypt({
  key: privateKey,
  padding: constants.RSA_PKCS1_OAEP_PADDING,
  oaepHash: 'sha256',
  oaepLabel: Buffer.from(`show-order-phone:v1:${year}:${id}`, 'utf8'),
}, Buffer.from(ciphertext, 'base64')).toString('utf8');

test('entry normalizes local, Australian international and overseas phones', () => {
  for (const input of ['0491570006', ' 0491 570 006 ', '0491-570-006', '+61 491 570 006', '61491570006']) {
    assert.equal(normalizeCustomerPhone(input), '+61491570006');
  }
  assert.equal(normalizeCustomerPhone('(03) 7010 1234'), '+61370101234');
  assert.equal(normalizeCustomerPhone('+1 202 555 0123'), '+12025550123');
});

test('new orders require a valid phone and reject extensions or embedded text', async () => {
  for (const value of [null, '', ' ', '123', 'call 0491570006', '+61491570006 x12', '0'.repeat(41)]) {
    assert.equal((await save(value)).ok, false);
    assert.equal(normalizeCustomerPhone(value ?? ''), undefined);
  }
});

test('the only stored field contains randomized RSA-OAEP ciphertext bound to year and order ID', async () => {
  const a = await save('0491 570 006');
  const b = await save('+61 491 570 006');
  assert.ok(a.ok && b.ok);
  assert.deepEqual(Object.keys(a.patch), ['customerPhoneSealedV1']);
  const ciphertext = a.patch.customerPhoneSealedV1;
  assert.equal(Buffer.from(ciphertext, 'base64').toString('base64'), ciphertext);
  assert.notEqual(ciphertext, b.patch.customerPhoneSealedV1);
  assert.equal(decrypt(ciphertext), '+61491570006');
  assert.equal(decrypt(b.patch.customerPhoneSealedV1), '+61491570006');
  assert.throws(() => decrypt(ciphertext, 2026));
  assert.throws(() => decrypt(ciphertext, 2027, 'ORD-OTHER'));
});

test('blank edits preserve saved phones and legacy rows even if encryption is unavailable', async () => {
  for (const order of [{}, { customerPhoneSealedV1: null }, { customerPhoneSealedV1: 'legacy' }]) {
    for (const value of ['', '   ']) {
      assert.deepEqual(await save(value, order, 'invalid key'), { ok: true, patch: {} });
    }
  }
});

test('replacement encrypts the new phone, explicit removal sends a null RTDB patch', async () => {
  const existing = { customerPhoneSealedV1: 'stored' };
  const result = await save('0491570007', existing);
  assert.equal(decrypt(result.patch.customerPhoneSealedV1), '+61491570007');
  assert.deepEqual(await save(null, existing), { ok: true, patch: { customerPhoneSealedV1: null } });
  assert.equal((await save('123', existing)).ok, false);
});

test('encryption errors do not return any phone, ciphertext or database patch', async () => {
  const result = await save('0491570006', null, 'not-a-valid-key');
  assert.equal(result.ok, false);
  assert.equal(result.patch, undefined);
  assert.doesNotMatch(JSON.stringify(result), /491570006/);
});

test('both form encryption and service lookup work together with the RTDB record key', async () => {
  const { orderSource } = await import('../customer-api/firebase.js');
  const { lookup } = await import('../customer-api/lookup.js');
  const saved = await save('0491 570 006');
  const rows = { 'ORD-TEST': { ...saved.patch, customerName: 'Example', customerEmail: 'customer@example.com' } };
  const source = orderSource(privateKey, async path => path === 'years/2027/showOrders' ? rows : null);
  const found = await lookup(source, { phone: '+61491570006' });
  assert.equal(found.orders[0].orderKey, '2027/ORD-TEST');
  assert.equal(found.customer.name, 'Example');
  assert.equal(JSON.stringify(found).includes(saved.patch.customerPhoneSealedV1), false);
});
