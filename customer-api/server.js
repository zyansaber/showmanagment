import { createPrivateKey, createPublicKey, createHash } from 'node:crypto';
import { service } from './http.js';
import { orderSource } from './firebase.js';
import { demoSource } from './demo.js';

const key = createPrivateKey({
  key:Buffer.from(process.env.PHONE_PRIVATE_KEY_B64 ?? '', 'base64'),format:'der',type:'pkcs8'
});
const fingerprint = createHash('sha256')
  .update(createPublicKey(key).export({type:'spki',format:'der'})).digest('hex');
if (fingerprint !== process.env.PHONE_PUBLIC_KEY_SHA256) throw Error('Phone key mismatch');
const app = service({
  source:orderSource(key), demo:demoSource(key),
  token:process.env.SHOW_API_TOKEN, allToken:process.env.SHOW_ALL_TOKEN
});
app.listen(Number(process.env.PORT || 3000),process.env.HOST || '127.0.0.1');
