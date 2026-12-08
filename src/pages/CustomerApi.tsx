import { useEffect, useState } from 'react';

const fields = [
  ['email', 'Customer key. Leading and trailing spaces are removed and case is ignored.'],
  ['name · phones', 'Most recent recorded name and every distinct phone or mobile number on matching orders.'],
  ['orders[].customer', 'Contact details as recorded on that order, including name, email, phone, mobile and address fields. Missing values are null.'],
  ['year · showId · showName', 'Show season, show identifier and exhibition name. The optional year filter selects one season.'],
  ['orderNumber · orderId', 'Recorded order number and system order ID. The system ID is used when a separate order number is unavailable.'],
  ['dealNumber · contractNumber', 'The deal number within the show and the separately recorded contract reference.'],
  ['date · model · orderType · status · handoverDealer', 'Order date, vehicle model, sale type, recorded order status and handover dealership.'],
  ['chassisNumber', 'Included only for Transfer from Stock. A historical transfer with a missing chassis returns null.'],
];

export default function CustomerApi() {
  const [example, setExample] = useState('');
  useEffect(() => {
    fetch('/api/openapi.json').then(r => r.json()).then(spec => {
      setExample(JSON.stringify(spec.paths['/api/customers/all'].get.responses['200'].content['application/json'].example, null, 2));
    }).catch(() => setExample('The example could not be loaded.'));
  }, []);
  const year = new URLSearchParams(window.location.search).get('year');
  const endpoint = '/api/customers/all' + (year === '2026' || year === '2027' ? '?year=' + year : '');
  const command = `curl "${window.location.origin}${endpoint}" --header "Authorization: Bearer $SHOW_CUSTOMER_EXPORT_API_KEY"`;
  return (
    <article className="mx-auto max-w-5xl space-y-8 rounded-2xl bg-white p-5 text-slate-900 md:p-10">
      <header className="border-b pb-6">
        <h1 className="text-3xl font-bold tracking-tight">Customer API</h1>
        <p className="mt-2 text-slate-600">Export customer contact details and all associated show orders, grouped by email.</p>
        <a href="/api/openapi.json" className="mt-3 inline-block font-semibold text-blue-700 underline">OpenAPI specification (JSON)</a>
      </header>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Export all customers</h2>
        <code className="block overflow-x-auto rounded-lg bg-teal-50 px-4 py-3 font-semibold text-teal-900">GET {endpoint}</code>
        <p>Send your export key in the Authorization header. Omit year to export both seasons, or add ?year=2027 or ?year=2026. Each email in customers maps to one profile. Orders missing an email are listed individually in ordersWithoutEmail.</p>
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-sm text-slate-100">{command}</pre>
      </section>
      <section><h2 className="mb-3 text-xl font-semibold">Response fields</h2>
        <dl className="divide-y">{fields.map(([label, desc]) =>
          <div key={label} className="grid gap-1 py-3 md:grid-cols-[2fr_3fr] md:gap-6">
            <dt className="break-words font-mono text-sm text-teal-800">{label}</dt><dd>{desc}</dd>
          </div>)}</dl>
      </section>
      <details className="rounded-lg border p-4"><summary className="cursor-pointer font-semibold">Example response · both seasons</summary>
        <pre className="mt-3 max-h-96 overflow-auto bg-slate-50 p-4 text-sm">{example}</pre>
      </details>
      <section><h2 className="mb-2 text-xl font-semibold">Status codes</h2>
        <p>200 returns the export, including empty collections when there are no orders. 400 indicates an invalid year, 401 an invalid or missing export key, and 405 an unsupported method. 502 indicates a data-source failure and 503 indicates that export is not configured.</p>
      </section>
    </article>
  );
}
