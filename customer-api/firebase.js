import { constants, createHmac, privateDecrypt, randomBytes } from 'node:crypto';
import { setImmediate as yieldEventLoop } from 'node:timers/promises';
import { Problem, normalizePhone, yearRoot } from './lookup.js';

const base = 'https://snowyrivercaravanshow-default-rtdb.asia-southeast1.firebasedatabase.app/';

// Read only the two seasonal order nodes used by Show Management. No caller
// input is accepted as a host, database path or authentication credential.
export async function readNode(path) {
  const r = await fetch(base + path + '.json', {
    signal: AbortSignal.timeout(13500), redirect:'error', cache:'no-store'
  });
  if (!r.ok) throw new Error('Database read failed');
  return r.json();
}

export function orderSource(key, read = readNode) {
  const cache = new Map(), pending = new Map();
  const salt = randomBytes(32);
  const digest = phone => createHmac('sha256', salt).update(phone).digest('hex');
  function openPhone(year, orderKey, sealed) {
    if (typeof sealed !== 'string' || sealed.length > 1024) throw new Error('Invalid encrypted field');
    const label = 'show-order-phone:v1:' + year + ':' + orderKey;
    const plain = privateDecrypt({ key, oaepHash:'sha256', oaepLabel:Buffer.from(label),
      padding:constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(sealed,'base64'));
    try { return normalizePhone(plain.toString('utf8')); }
    finally { plain.fill(0); }
  }

  // Cache only a process-specific digest per ciphertext. Every request
  // checks the current snapshot, including removed, changed and deleted rows.
  function phoneDigest(year, orderKey, sealed) {
    if (typeof sealed !== 'string' || sealed.length > 1024) throw new Error('Invalid encrypted field');
    const cacheKey = JSON.stringify([year, orderKey, sealed]);
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const value = digest(openPhone(year, orderKey, sealed));
    if (cache.size >= 12000) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, value);
    return value;
  }

  async function index(year) {
    const raw = await read(yearRoot(year) + 'showOrders');
    if (raw !== null && typeof raw !== 'object') throw new Error('Invalid source');
    const byPhone = new Map();
    let count = 0;
    for (const [key, data] of Object.entries(raw ?? {})) {
      if (data?.customerPhoneSealedV1 == null) continue;
      if (++count % 16 === 0) await yieldEventLoop();
      let hash;
      try { hash = phoneDigest(year,key,data.customerPhoneSealedV1); }
      catch { throw new Problem(503,'PHONE_INDEX_UNAVAILABLE'); }
      if (!byPhone.has(hash)) byPhone.set(hash,[]);
      byPhone.get(hash).push({year,key,data});
    }
    return byPhone;
  }
  return {
    // Read the full season without going through the per-phone lookup index.
    // Phone decryption stays request-local and no plaintext is cached.
    async season(year, signal) {
      const prefix = yearRoot(year);
      const [orders, shows] = await Promise.all([
        read(prefix+'showOrders'), read(prefix+'shows')
      ]);
      for (const node of [orders, shows]) {
        if (node !== null && typeof node !== 'object') throw new Error('Invalid seasonal snapshot');
      }
      const rows = [];
      let count = 0;
      for (const [orderKey, data] of Object.entries(orders ?? {})) {
        if (data === null) continue;
        if (typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid order');
        let phone = null;
        let phoneStatus = 'missing';
        if (data.customerPhoneSealedV1 != null) {
          if (++count % 12 === 0) await yieldEventLoop();
          signal?.throwIfAborted();
          try {
            phone = openPhone(year, orderKey, data.customerPhoneSealedV1);
            phoneStatus = 'available';
          } catch {
            // Do not discard the order or infer a number from other fields.
            phoneStatus = 'unreadable';
          }
        }
        rows.push({year, key:orderKey, data, phone, phoneStatus});
      }
      return {year, rows, shows:shows ?? {}};
    },
    async orders(year, phone) {
      if (!pending.has(year)) pending.set(year, index(year).finally(()=>pending.delete(year)));
      const matches = (await pending.get(year)).get(digest(phone)) ?? [];
      if (matches.length > 100) throw new Problem(422,'TOO_MANY_MATCHES');
      return matches.map(r => ({...r, data:{...r.data,customerPhoneE164:phone}}));
    },
    async show(year,key) {
      if (/[.#$/\[\]\u0000-\u001f\u007f]/.test(key)) throw new Error('Invalid show key');
      const ref = yearRoot(year) + 'shows/' + encodeURIComponent(key) + '/';
      const [name,handoverDealer] = await Promise.all([read(ref+'name'),read(ref+'handoverDealer')]);
      return {name,handoverDealer};
    }
  };
}
