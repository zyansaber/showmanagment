# Show customer orders

Use a dedicated Node 22+ web service rooted at `customer-api`. Install with `npm ci`, run `npm test`, start with `npm start`. For Render, set HOST to 0.0.0.0. PORT is supplied by the platform. The static website continues to build from the repository root. Run `npm run test:customer-phone` at the root with Node 24 to test form encryption and lookup together.

## Server integration

Send a JSON POST to `/api/v1/customers/by-phone` with `Authorization: Bearer <server token>` over HTTPS. This integration can read orders across dealerships. Keep the token in a server-side secret store. Do not put it in the website, a URL, an exported Postman collection or logs. Requests with a browser Origin are rejected. The endpoint does not authenticate a customer by the phone number.

Use `/api/v1/test/customers/by-phone` to test against synthetic records in memory. An Australian example is `{"phone":"0491 570 006"}`. The test service returns two orders for this number. The live service never inserts or searches the fixtures. See `/openapi.json` for the contract and `/healthz` for process health.

The current seasons are 2026 and 2027. Each request reads the latest seasonal order snapshots, uses the record key to open encrypted phones and resolves show details only for matching rows. No derived phone table is written. A per-process cache holds keyed digests for unchanged encrypted values. On larger datasets transition to a restricted server-owned index and dedicated database credentials. Database access must remain under the control of the data owner. The service fails closed on upstream read errors. Keep database access controls and the staff sign-in flow under separate review.

A shared number returns 409 without any contact information if identity is ambiguous. Retry with an independently known email or customer ID. When no CRM ID is present, multiple orders require matching normalized full names and email addresses in addition to the phone. The result flags this as phoneNameEmail and never creates a master customer record. Count includes pending and cancelled orders. Deposit is the value entered on the order and is not evidence of payment.

## Keys

Configure SHOW_API_TOKEN with 32 random bytes encoded as base64url. PHONE_PRIVATE_KEY_B64 holds the base64-encoded PKCS#8 DER RSA private key corresponding to the site's public key. PHONE_PUBLIC_KEY_SHA256 is the lowercase hex SHA-256 of the SPKI DER public key. The service checks the fingerprint on startup. Do not replace the private key independently of the site. Preserve it in the organization's secret manager. Losing it makes previously saved phones unreadable. A future encryption key change needs a new versioned phone field with support for reading old records. API bearer token rotation is independent.

Orders without a phone field remain unsearchable until a verified number is supplied. Both new-order forms seal normalized phones with RSA-OAEP SHA-256, bound to the season and order record key. Never relocate encrypted values between orders or seasons. Edits with an empty input leave existing phones unchanged. An explicit removal clears the field. No phone values or token strings are logged by the service.
