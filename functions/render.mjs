import { createServer } from 'node:http';
import { allCustomers } from './customer-api.mjs';

createServer((req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/api/customers/all') return void allCustomers(req, res);
  if (path === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok' }));
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Unknown endpoint' }));
}).listen(Number(process.env.PORT || 10000), '0.0.0.0');
