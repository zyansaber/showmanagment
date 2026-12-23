import { seasons, id, str, formatOrder } from './lookup.js';

// A customer's identity is never inferred from a shared phone or name alone.
// Weakly identified legacy rows retain their own unique season/record key.
function grouping(row) {
  const {data, phone, year, key} = row;
  const customerId = id(data.customerId);
  if (customerId) return ['customerId', customerId];
  const name = str(data.customerName)?.toLowerCase().replace(/\s+/g,' ');
  const email = str(data.customerEmail)?.toLowerCase();
  if (phone && name && email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return ['phoneNameEmail', phone, name, email];
  }
  return ['singleOrder', year, key];
}

function showsById(shows) {
  const entries = Object.entries(shows).filter(([,v])=>v && typeof v === 'object');
  const byId = new Map(entries);
  for (const [,show] of entries) {
    const showId = id(show.id);
    if (showId) byId.set(showId,show);
  }
  return byId;
}

function newest(a,b) {
  return (b.date ?? '').localeCompare(a.date ?? '') || b.year-a.year ||
    a.orderKey.localeCompare(b.orderKey);
}

export async function allCustomers(source,signal) {
  const snapshots = await Promise.all(seasons.map(year => source.season(year,signal)));
  const groups = new Map();
  const ordersByYear = {};
  let orderCount = 0, ordersWithPhone = 0, unreadablePhoneCount = 0;

  for (const {year,rows,shows} of snapshots) {
    const byId = showsById(shows);
    ordersByYear[year] = rows.length;
    orderCount += rows.length;
    for (const row of rows) {
      const {data,phone,phoneStatus} = row;
      if (phone) ordersWithPhone++;
      if (phoneStatus === 'unreadable') unreadablePhoneCount++;
      const identity = grouping(row);
      const key = JSON.stringify(identity);
      if (!groups.has(key)) groups.set(key,{
        customerId:id(data.customerId), matchBasis:identity[0], orders:[]
      });
      const show = byId.get(id(data.showId));
      // Explicit projection: no attachments, internal notes or encrypted fields.
      groups.get(key).orders.push({
        ...formatOrder(row,show),
        showName:str(show?.name) ?? str(data.showName),
        customerName:str(data.customerName), customerEmail:str(data.customerEmail),
        customerPhone:phone, phoneStatus,
        salesperson:str(data.salesperson),
        dealerConfirm:typeof data.dealerConfirm === 'boolean' ? data.dealerConfirm : null
      });
    }
  }

  const customers = Array.from(groups.values(),({customerId,matchBasis,orders})=>{
    orders.sort(newest);
    const latest = orders[0];
    return {
      customerId, name:latest.customerName, phone:latest.customerPhone, email:latest.customerEmail,
      matchBasis:orders.length===1 && !customerId ? 'singleOrder' : matchBasis,
      orderCount:orders.length,orders
    };
  });
  customers.sort((a,b)=>newest(a.orders[0],b.orders[0]));
  return {
    customerGroupCount:customers.length, orderCount, ordersByYear,
    ordersWithPhone, ordersWithoutPhone:orderCount-ordersWithPhone, unreadablePhoneCount, customers
  };
}
