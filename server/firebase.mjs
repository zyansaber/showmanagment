import { onRequest } from 'firebase-functions/v2/https';
import { allCustomers } from './customer-api.mjs';

export const exportShowCustomers = onRequest({
  region: 'asia-southeast1',
  invoker: 'public',
  secrets: ['SHOW_CUSTOMER_EXPORT_API_KEY', 'SHOW_CONTACT_ENCRYPTION_KEY'],
}, allCustomers);
