import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

export class Problem extends Error {
  constructor(status, code) { super(code); this.status = status; }
}

export const str = value => typeof value === 'string' && value.trim() ? value.trim() : null;
export const id = value => Number.isSafeInteger(value) ? String(value) : str(value);
const money = value => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || !/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value.trim())) return null;
  const n = Number(value.trim().replace(/[$,]/g, ''));
  return Number.isFinite(n) ? n : null;
};

export function normalizePhone(value) {
  const raw = str(value);
  if (raw && raw.length <= 40 && /^\+?[0-9() .-]+$/.test(raw)) {
    const p = parsePhoneNumberFromString(raw, {defaultCountry:'AU', extract:false});
    if (p?.isValid() && !p.ext) return p.number;
  }
  throw new Problem(400, 'INVALID_PHONE');
}

export const seasons = [2026, 2027];
export function yearRoot(year) {
  if (!seasons.includes(year)) throw new Error('Unsupported season');
  return year === 2026 ? '' : 'years/' + year + '/';
}

export function formatOrder({year, key, data:o}, show) {
  const type = str(o.orderType);
  return {
    year, orderKey: year + '/' + key, orderId: id(o.id) ?? id(o.orderId) ?? key,
    contractNumber: id(o.contractNumber), dealNumber: id(o.dealNumber),
    showId: id(o.showId), showName: str(show?.name), date: str(o.date),
    handoverDealer: str(o.handoverDealer) ?? str(show?.handoverDealer),
    orderType: type, model: str(o.model),
    chassisNumber: type === 'Transfer from Stock' ? str(o.chassisNumber) : null,
    orderStatusId: str(o.orderStatusId), status: str(o.status),
    contractValueAUD: money(o.contractValue),
    depositReceivedAsEnteredAUD: money(o.depositReceived),
    expectedHandoverDate: str(o.expectedHandoverDate)
  };
}

export async function lookup(source, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(k => !['phone','customerId','email'].includes(k))) {
    throw new Problem(400, 'INVALID_BODY');
  }
  const phone = normalizePhone(body.phone);
  const requestedId = str(body.customerId);
  if ('customerId' in body && (!requestedId || requestedId.length > 128)) {
    throw new Problem(400, 'INVALID_CUSTOMER_ID');
  }
  const email = str(body.email)?.toLowerCase();
  if ('email' in body && (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new Problem(400, 'INVALID_EMAIL');
  }
  const byYear = await Promise.all(seasons.map(year => source.orders(year, phone)));
  const rows = byYear.flat().filter(({data:o}) => o?.customerPhoneE164 === phone &&
    (!requestedId || id(o.customerId) === requestedId) &&
    (!email || str(o.customerEmail)?.toLowerCase() === email));
  if (!rows.length) throw new Problem(404, 'NO_MATCH');
  // No new master customer IDs are created. Where a persistent ID is absent,
  // group contacts only when phone, full name AND email agree on every order.
  const customerId = id(rows[0].data.customerId);
  const contact = o => {
    const name = str(o.customerName)?.toLowerCase().replace(/\s+/g,' ');
    const mail = str(o.customerEmail)?.toLowerCase();
    return name && mail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)
      ? JSON.stringify([name,mail]) : null;
  };
  if (rows.length > 1) {
    const proof = contact(rows[0].data);
    if (rows.some(({data:o}) => id(o.customerId) !== customerId ||
        (!customerId && (!proof || contact(o) !== proof)))) {
      throw new Problem(409, 'AMBIGUOUS_PHONE');
    }
  }
  rows.sort((a,b) => (str(b.data.date) ?? '').localeCompare(str(a.data.date) ?? '') ||
    b.year-a.year || a.key.localeCompare(b.key));
  const shows = new Map();
  const orders = await Promise.all(rows.map(async row => {
    const showId = id(row.data.showId);
    const valid = showId && showId.length <= 180 && !/[.#$/\[\]\u0000-\u001f\u007f]/.test(showId);
    const ref = row.year + '/' + showId;
    if (valid && !shows.has(ref)) shows.set(ref, source.show(row.year, showId));
    return formatOrder(row, valid ? await shows.get(ref) : null);
  }));
  const latest = rows[0].data;
  return {
    phone, matchBasis: customerId ? 'customerId' : rows.length === 1 ? 'singleOrder' : 'phoneNameEmail',
    customer: {customerId, name:str(latest.customerName), email:str(latest.customerEmail)},
    orderCount:orders.length, orders
  };
}
