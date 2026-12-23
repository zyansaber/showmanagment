# Show customer orders

Use a dedicated Node 22+ web service rooted at `customer-api`. Install with `npm ci`, run `npm test`, start with `npm start`. For Render, set HOST to 0.0.0.0. PORT is supplied by the platform. The static website continues to build from the repository root. Run `npm run test:customer-phone` at the root with Node 24 to test form encryption and lookup together.

## Full export

Use a server-side client and send a single HTTPS GET to `/all` with
`Authorization: Bearer <SHOW_ALL_TOKEN>`. Leave the body and query string empty.
Use `/test/all` for the five synthetic orders in the [API contract](./openapi.json).
The versioned paths are `/api/v1/customers/all` and `/api/v1/test/customers/all`.
Keep tokens in a secret manager and out of URLs, browsers, logs and shared files.
The service rejects browser Origin headers and disables response caching.

- Read `customers[].orders[]` for the complete set of 2026 and 2027 Show Management orders, including pending and cancelled records. An order without a phone remains in the response. No pagination or 100-order limit applies to exports.
- For downstream imports, use `orderKey` (year and Firebase record key) as the stable order identifier. Each order appears once. Check `orderCount` and `ordersByYear` after importing. Retry after a failed read. A failed season does not produce a partial success.
- `customerGroupCount` counts groups, not distinct people. Matching customer IDs are grouped across years. Without an ID, all three of normalized phone, name and email must match. Ambiguous orders remain separate. Each group shows its newest order's details and retains the original contact fields per order.
- `phoneStatus` records whether a phone is available, missing or unreadable. The latter two return null and both contribute to `ordersWithoutPhone`. The subset with failed decryption or validation contributes to `unreadablePhoneCount`.
- Only stock transfers expose a chassis number. Deposits reflect amounts entered on the order. Payment verification, attachments, internal notes and encrypted fields are outside the export.

## Existing phone integration

Send a JSON POST to `/api/v1/customers/by-phone` with `Authorization: Bearer <server token>` over HTTPS. This integration can read orders across dealerships. Keep the token in a server-side secret store. Do not put it in the website, a URL, an exported Postman collection or logs. Requests with a browser Origin are rejected. The endpoint does not authenticate a customer by the phone number.

Use `/api/v1/test/customers/by-phone` to test against synthetic records in memory. An Australian example is `{"phone":"0491 570 006"}`. The test service returns two orders for this number. The live service never inserts or searches the fixtures. See `/openapi.json` for the contract and `/healthz` for process health.

The current seasons are 2026 and 2027. Each request reads the latest seasonal order snapshots, uses the record key to open encrypted phones and resolves show details only for matching rows. No derived phone table is written. A per-process cache holds keyed digests for unchanged encrypted values. On larger datasets transition to a restricted server-owned index and dedicated database credentials. Database access must remain under the control of the data owner. The service fails closed on upstream read errors. Keep database access controls and the staff sign-in flow under separate review.

A shared number returns 409 without any contact information if identity is ambiguous. Retry with an independently known email or customer ID. When no CRM ID is present, multiple orders require matching normalized full names and email addresses in addition to the phone. The result flags this as phoneNameEmail and never creates a master customer record. Count includes pending and cancelled orders. Deposit is the value entered on the order and is not evidence of payment.

## Keys

Configure SHOW_ALL_TOKEN for exports and SHOW_API_TOKEN for phone lookups. Generate each independently from 32 random bytes encoded as base64url. Both values must be present and different. PHONE_PRIVATE_KEY_B64 holds the base64-encoded PKCS#8 DER RSA private key corresponding to the site's public key. PHONE_PUBLIC_KEY_SHA256 is the lowercase hex SHA-256 of the SPKI DER public key. The service checks the fingerprint on startup. Do not replace the private key independently of the site. Preserve it in the organization's secret manager. Losing it makes previously saved phones unreadable. A future encryption key change needs a new versioned phone field with support for reading old records. API bearer token rotation is independent.

Orders without a phone field appear in the full export and cannot be looked up by phone until a verified number is supplied. Both new-order forms seal normalized phones with RSA-OAEP SHA-256, bound to the season and order record key. Never relocate encrypted values between orders or seasons. Edits with an empty input leave existing phones unchanged. An explicit removal clears the field. No phone values or token strings are logged by the service.
