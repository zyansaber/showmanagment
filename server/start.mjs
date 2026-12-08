import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import sirv from 'sirv';
import { customerLookup } from './customer-api.mjs';
import { sealOrderContact } from './order-contact.mjs';

const staticSite = sirv(fileURLToPath(new URL('../dist/', import.meta.url)), { single: true, etag: true });
createServer((req, res) => {
  const path = req.url?.split('?')[0];
  if (path === '/api/customers/lookup') return void customerLookup(req, res);
  if (path === '/api/order-contact/seal') return void sealOrderContact(req, res);
  if (req.method === 'GET' || req.method === 'HEAD') return staticSite(req, res);
  res.writeHead(405, { Allow: 'GET, HEAD' }).end();
}).listen(Number(process.env.PORT || 4173), '0.0.0.0');
