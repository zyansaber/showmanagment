import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { activeYear } from '@/lib/showYear';

type ContactDraft = { customerEmail?: string; customerPhone?: string };

export async function contactForOrder(orderId: string, draft: ContactDraft, previous?: string) {
  const email = draft.customerEmail?.trim() || '';
  const phone = draft.customerPhone?.trim() || '';
  if (!email && !phone) return previous ? { sealedCustomerContact: previous } : {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid customer email to save contact details.');
  const response = await fetch('/api/order-contact/seal', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, year: activeYear, email, phone }),
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Contact details could not be saved. The order has not been submitted.');
  }
  const { sealed } = await response.json();
  if (typeof sealed !== 'string' || !sealed) throw new Error('Contact details could not be saved.');
  return { sealedCustomerContact: sealed };
}

export default function CustomerContactFields({ draft, onChange, saved }: {
  draft: ContactDraft; onChange: (change: ContactDraft) => void; saved: boolean;
}) {
  return <>
    <div className="space-y-2">
      <Label htmlFor="show-order-customer-email">Customer email</Label>
      <Input id="show-order-customer-email" type="email" maxLength={254} value={draft.customerEmail ?? ''}
        onChange={e => onChange({customerEmail: e.target.value})} />
      {saved && <p className="text-xs text-muted-foreground">Contact already recorded. Leave both fields blank to keep it, or enter replacement details.</p>}
    </div>
    <div className="space-y-2">
      <Label htmlFor="show-order-customer-phone">Customer phone</Label>
      <Input id="show-order-customer-phone" type="tel" maxLength={64} value={draft.customerPhone ?? ''}
        onChange={e => onChange({customerPhone: e.target.value})} />
    </div>
  </>;
}
