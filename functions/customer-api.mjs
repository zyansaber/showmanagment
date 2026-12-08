import { createHash, timingSafeEqual } from 'node:crypto';

import { GoogleAuth } from 'google-auth-library';
import { openContact } from './order-contact.mjs';

const database = 'https://snowyrivercaravanshow-default-rtdb.asia-southeast1.firebasedatabase.app';
const text = (...values) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
};
const emailKey = value => (typeof value === 'string' ? value.trim().toLowerCase() : '');

function contact(order) {
  const details = {
    ...(typeof order.customerName === 'object' ? order.customerName : {}),
    ...order.customerDetails,
    ...(typeof order.customer === 'object' ? order.customer : {}),
  };
  return {
    email: emailKey(text(order.customerEmail, details.email, details.emailAddress)),
    name: text(order.customerName, details.name, [details.firstName, details.lastName].filter(Boolean).join(' '), order.customer),
    phone: text(order.customerPhone, order.customerMobile, details.phone, details.phoneNumber, details.mobile),
    mobile: text(order.customerMobile, details.mobile),
    address: text(order.customerAddress, details.address, details.streetAddress, details.address?.street),
    suburb: text(order.customerSuburb, details.suburb, details.address?.suburb),
    state: text(order.customerState, details.state, details.address?.state),
    postcode: text(order.customerPostcode, details.postcode, details.address?.postcode),
    country: text(order.customerCountry, details.country, details.address?.country),
  };
}

function newestFirst(a, b) {
  return b.year - a.year || (b.date ?? '').localeCompare(a.date ?? '') || a.orderId.localeCompare(b.orderId);
}

export function customerExport(datasets) {
  const groups = new Map();
  const ordersWithoutEmail = [];
  for (const { year, shows, showOrders } of datasets) {
    const names = new Map();
    for (const [key, show] of Object.entries(shows ?? {})) {
      if (!show) continue;
      names.set(key, show.name);
      if (show.id) names.set(String(show.id), show.name);
    }
    for (const [key, order] of Object.entries(showOrders ?? {})) {
      if (!order) continue;
      const customer = contact(order);
      if (order.sealedCustomerContact) {
        const saved = openContact(order.sealedCustomerContact, year, text(order.id, order.orderId, key));
        customer.email = emailKey(saved.email);
        customer.phone = saved.phone || null;
      }
      const type = text(order.orderType);
      const record = {
        year, showId: text(order.showId), showName: text(names.get(String(order.showId)), order.showName),
        orderId: text(order.id, order.orderId, key),
        orderNumber: text(order.orderNumber, order.id, order.orderId, key),
        dealNumber: order.dealNumber ?? null, contractNumber: text(order.contractNumber),
        date: text(order.date), model: text(order.model), orderType: type, status: text(order.status),
        handoverDealer: text(order.handoverDealer), customer,
        ...(type?.toLowerCase() === 'transfer from stock' ? { chassisNumber: text(order.chassisNumber) } : {}),
      };
      if (!customer.email) {
        ordersWithoutEmail.push(record);
        continue;
      }
      if (!groups.has(customer.email)) groups.set(customer.email, []);
      groups.get(customer.email).push(record);
    }
  }
  const customers = Object.fromEntries(Array.from(groups.keys()).sort().map(email => {
    const orders = groups.get(email).sort(newestFirst);
    const phones = [...new Set(orders.flatMap(o => [o.customer.phone, o.customer.mobile]).filter(Boolean))];
    return [email, { email, name: orders.find(o => o.customer.name)?.customer.name ?? null, phones, orders }];
  }));
  return { customers, ordersWithoutEmail: ordersWithoutEmail.sort(newestFirst) };
}

const auth = new GoogleAuth({ scopes: [
  'https://www.googleapis.com/auth/firebase.database', 'https://www.googleapis.com/auth/userinfo.email',
] });
async function readYear(year) {
  const prefix = year === 2026 ? '' : '/years/2027';
  const read = async node => {
    const headers = await auth.getRequestHeaders();
    const response = await fetch(database + prefix + '/' + node + '.json', {
      headers, signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Could not read show records');
    return response.json();
  };
  const [shows, showOrders] = await Promise.all([read('shows'), read('showOrders')]);
  return { year, shows, showOrders };
}

export function exportHandler({ read = readYear, apiKey = () => process.env.SHOW_CUSTOMER_EXPORT_API_KEY } = {}) {
  return async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(JSON.stringify(data));
    };
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(405, { error: 'Use GET.' });
    }
    const key = apiKey();
    if (!key || key.length < 32) return send(503, { error: 'Customer export is not configured.' });
    const hash = s => createHash('sha256').update(s).digest();
    if (!timingSafeEqual(hash(req.headers.authorization ?? ''), hash('Bearer ' + key))) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      return send(401, { error: 'Valid API credentials required.' });
    }
    const requested = new URLSearchParams((req.url ?? '').split('?')[1]).getAll('year');
    if (requested.length > 1 || (requested.length && !['2026', '2027'].includes(requested[0]))) {
      return send(400, { error: 'Use year=2026 or year=2027, or omit year for both seasons.' });
    }
    const years = requested.length ? [Number(requested[0])] : [2026, 2027];
    try {
      return send(200, customerExport(await Promise.all(years.map(year => read(year)))));
    } catch {
      return send(502, { error: 'Show records are temporarily unavailable.' });
    }
  };
}

export const allCustomers = exportHandler();
