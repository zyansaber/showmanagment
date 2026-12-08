import { useEffect, useState } from 'react';

const fields = [
  ['email', 'Customer key. Leading and trailing spaces are removed and case is ignored.'],
  ['name · phones', 'Most recent recorded name and every distinct phone or mobile number on matching orders.'],
  ['orders[].customer', 'Contact details as recorded on that order, including name, email, phone, mobile and address fields. Missing values are null.'],
  ['year · showId · showName', 'Show season, show identifier and exhibition name. Both the 2026 and 2027 seasons are included.'],
  ['orderNumber · orderId', 'Recorded order number and system order ID. The system ID is used when a separate order number is unavailable.'],
  ['dealNumber · contractNumber', 'The deal number within the show and the separately recorded contract reference.'],
  ['date · model · orderType · status · handoverDealer', 'Order date, vehicle model, sale type, recorded order status and handover dealership.'],
  ['chassisNumber', 'Included only for Transfer from Stock. A historical transfer with a missing chassis returns null.'],
];

export default function CustomerApi() {
  const [example, setExample] = useState('');
  useEffect(() => {
    fetch('/api/openapi.json').then(r => r.json()).then(spec => {
      setExample(JSON.stringify(spec.paths['/api/customers/lookup'].post.responses['200'].content['application/json'].example, null, 2));
    }).catch(() => setExample('The example could not be loaded.'));
  }, []);
  const command = [
    'curl --request POST "' + window.location.origin + '/api/customers/lookup" ' + '\\',
    '  --header "Authorization: Bearer $SHOW_CUSTOMER_API_KEY" ' + '\\',
    '  --header "Content-Type: application/json" ' + '\\',
    '  --data \'{"email":"alex@example.com"}\'',
  ].join('\n');
  return (
    <article className="mx-auto max-w-5xl space-y-8 rounded-2xl bg-white p-5 text-slate-900 md:p-10">
      <header className="border-b pb-6">
        <h1 className="text-3xl font-bold tracking-tight">Customer API</h1>
        <p className="mt-2 text-slate-600">Look up a customer’s contact details and show order history by email.</p>
        <a href="/api/openapi.json" className="mt-3 inline-block font-semibold text-blue-700 underline">OpenAPI specification (JSON)</a>
      </header>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Look up a customer</h2>
        <code className="block overflow-x-auto rounded-lg bg-teal-50 px-4 py-3 font-semibold text-teal-900">POST /api/customers/lookup</code>
        <p>Send the email in the JSON body and your server-issued key in the Authorization header. Orders without a recorded customer email cannot be matched.</p>
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-sm text-slate-100">{command}</pre>
      </section>
      <section><h2 className="mb-3 text-xl font-semibold">Response fields</h2>
        <dl className="divide-y">{fields.map(([label, desc]) =>
          <div key={label} className="grid gap-1 py-3 md:grid-cols-[2fr_3fr] md:gap-6">
            <dt className="break-words font-mono text-sm text-teal-800">{label}</dt><dd>{desc}</dd>
          </div>)}</dl>
      </section>
      <details className="rounded-lg border p-4"><summary className="cursor-pointer font-semibold">Example response · two orders for one customer</summary>
        <pre className="mt-3 max-h-96 overflow-auto bg-slate-50 p-4 text-sm">{example}</pre>
      </details>
      <section><h2 className="mb-2 text-xl font-semibold">Status codes</h2>
        <p>200 returns the customer profile. 404 means no matching order. 401 means the key is missing or invalid. 400, 405, 413 and 415 indicate a request error. 502 indicates a data-source failure and 503 indicates that lookup is not configured.</p>
      </section>
    </article>
  );
}
