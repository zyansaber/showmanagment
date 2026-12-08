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
        throw new Error('This selection contains encrypted contacts. Use the authenticated server export for these records.');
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


export function downloadJson(data, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function combineSeasonExports(exports) {
  const seasons = new Map();
  for (const data of exports) {
    if (!data.customers || !Array.isArray(data.ordersWithoutEmail)) throw new Error('Choose customer JSON exports from this site.');
    const records = [...Object.values(data.customers).flatMap(profile => profile.orders), ...data.ordersWithoutEmail];
    for (const record of records) {
      if (![2026, 2027].includes(record.year) || !record.orderId || !record.customer) throw new Error('Invalid order in the selected file.');
      if (!seasons.has(record.year)) seasons.set(record.year, new Map());
      seasons.get(record.year).set(record.orderId, record);
    }
  }
  return customerExport([...seasons].map(([year, orders]) => ({year, showOrders: Object.fromEntries(orders)})));
}
