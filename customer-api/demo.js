import { constants, publicEncrypt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { seasons, yearRoot } from './lookup.js';
import { orderSource } from './firebase.js';

// A separate in-memory dataset. The test route never queries the live database.
export function demoSource(privateKey) {
  const root = JSON.parse(readFileSync(new URL('./test/fixture.json',import.meta.url),'utf8'));
  for (const year of seasons) {
    const season = yearRoot(year) ? root.years[year] : root;
    for (const [key,row] of Object.entries(season.showOrders)) {
      if (!row.customerPhoneE164) continue;
      row.customerPhoneSealedV1 = publicEncrypt({
        key: privateKey, oaepHash:'sha256', padding:constants.RSA_PKCS1_OAEP_PADDING,
        oaepLabel:Buffer.from('show-order-phone:v1:' + year + ':' + key)
      },Buffer.from(row.customerPhoneE164)).toString('base64');
      delete row.customerPhoneE164;
    }
  }
  return orderSource(privateKey,async path => path.split('/').reduce((value,k)=>value && Object.hasOwn(value,k)?value[k]:null,root));
}
