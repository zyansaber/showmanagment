import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Problem, lookup } from './lookup.js';

export const route = '/api/v1/customers/by-phone';
export const testRoute = '/api/v1/test/customers/by-phone';
const spec = JSON.parse(readFileSync(new URL('./openapi.json',import.meta.url),'utf8'));
if (process.env.RENDER_EXTERNAL_URL) spec.servers = [{ url: process.env.RENDER_EXTERNAL_URL }];
function reply(res, status, payload) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(payload));
}
async function readBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new Problem(415,'JSON_REQUIRED');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2048) throw new Problem(413,'BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Problem(400,'INVALID_JSON'); }
}

export function service({source, demo, token, limit=60, timeout=20000}) {
  if (!token || !/^[a-zA-Z0-9_-]{43,128}$/.test(token)) throw new Error('Configure a random 32-byte base64url token.');
  const expected = Buffer.from(token);
  let requests = 0, windowStart = Date.now();
  return createServer({requestTimeout:15000, headersTimeout:10000}, async (req,res) => {
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
    let timer;
    try {
      if (req.method === 'GET') {
        if (req.url === '/healthz') return reply(res,200,{ok:true});
        if (req.url === '/openapi.json') return reply(res,200,spec);
        if (req.url === '/') return reply(res,200,{name:'Show Management customer orders',
          documentation:'/openapi.json',method:'POST',production:route,test:testRoute,
          authentication:'Bearer token required. Server-to-server only.'});
      }
      if (req.url !== route && req.url !== testRoute) throw new Problem(404,'UNKNOWN_ROUTE');
      if (req.method !== 'POST') throw new Problem(405,'POST_REQUIRED');
      if (req.headers.origin !== undefined) throw new Problem(403,'SERVER_ONLY');
      const value = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(req.headers.authorization ?? '')?.[1];
      const supplied = Buffer.from(value ?? '');
      if (!value || supplied.length !== expected.length || !timingSafeEqual(supplied,expected)) {
        res.setHeader('WWW-Authenticate','Bearer');
        throw new Problem(401,'UNAUTHORIZED');
      }
      if (Date.now()-windowStart >= 60000) { requests=0; windowStart=Date.now(); }
      if (++requests > limit) throw new Problem(429,'RATE_LIMITED');
      const body = await readBody(req);
      const isDemo = req.url === testRoute;
      const data = await Promise.race([
        lookup(isDemo ? demo : source,body),
        new Promise((_,reject) => { timer = setTimeout(() => reject(new Problem(504,'SOURCE_TIMEOUT')),timeout); })
      ]);
      reply(res,200,{...data,environment:isDemo?'test':'production'});
    } catch (error) {
      if (!res.destroyed && !res.headersSent) {
        if (error instanceof Problem) reply(res,error.status,{error:error.message});
        else reply(res,503,{error:'SOURCE_UNAVAILABLE'});
      }
    } finally { clearTimeout(timer); }
  });
}
