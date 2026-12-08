import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const validEmail = email => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

function encryptionKey() {
  const key = process.env.SHOW_CONTACT_ENCRYPTION_KEY ?? '';
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error('Contact storage is not configured');
  return Buffer.from(key, 'hex');
}

export function sealContact(contact, year, orderId) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce);
  cipher.setAAD(Buffer.from(JSON.stringify([year, orderId])));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(contact), 'utf8'), cipher.final()]);
  return [nonce, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}

export function openContact(sealed, year, orderId) {
  const [nonce, tag, ciphertext] = sealed.split('.').map(part => Buffer.from(part, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), nonce);
  decipher.setAAD(Buffer.from(JSON.stringify([year, orderId])));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'));
}

// The order form can encrypt a new contact. Only the credentialled lookup can read it.
export async function sealOrderContact(req, res) {
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'POST') return send(405, { error: 'Use POST.' });
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return send(415, { error: 'Use application/json.' });
  let input;
  try {
    let bytes = 0;
    const chunks = [];
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 2048) return send(413, { error: 'Request too large.' });
      chunks.push(chunk);
    }
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch { return send(400, { error: 'Invalid JSON.' }); }
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!validEmail(email) || typeof input.phone !== 'string' || input.phone.length > 64 ||
    ![2026, 2027].includes(input.year) || typeof input.orderId !== 'string' || !input.orderId || input.orderId.length > 250) {
    return send(400, { error: 'Invalid customer contact or order identifier.' });
  }
  try {
    return send(200, { sealed: sealContact({ email, phone: input.phone.trim() }, input.year, input.orderId) });
  } catch {
    return send(503, { error: 'Customer contact storage is not configured.' });
  }
}
