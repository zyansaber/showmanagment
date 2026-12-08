import { createDecipheriv } from 'node:crypto';


function encryptionKey() {
  const key = process.env.SHOW_CONTACT_ENCRYPTION_KEY ?? '';
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error('Contact storage is not configured');
  return Buffer.from(key, 'hex');
}

export function openContact(sealed, year, orderId) {
  const [nonce, tag, ciphertext] = sealed.split('.').map(part => Buffer.from(part, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), nonce);
  decipher.setAAD(Buffer.from(JSON.stringify([year, orderId])));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'));
}

