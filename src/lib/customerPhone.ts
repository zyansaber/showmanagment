import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

export type PhoneFields = { customerPhoneSealedV1?: string | null };
type PhoneChange =
  | { ok: true; patch: PhoneFields }
  | { ok: false; message: string };

export function normalizeCustomerPhone(value: string): string | undefined {
  const raw = value.trim();
  if (raw.length > 40 || !/^\+?[0-9() .-]+$/.test(raw)) return undefined;
  const parsed = parsePhoneNumberFromString(raw, { defaultCountry: 'AU', extract: false });
  return parsed?.isValid() && !parsed.ext ? parsed.number : undefined;
}

// Blank edits leave the existing value untouched. Only the remove button sends null.
export async function customerPhoneChange(
  draft: string | null, editingOrder: PhoneFields | null,
  year: number, orderId: string, publicKeySpki: string,
): Promise<PhoneChange> {
  if (draft === null && editingOrder?.customerPhoneSealedV1) {
    return { ok: true, patch: { customerPhoneSealedV1: null } };
  }
  if (!draft?.trim()) {
    return editingOrder
      ? { ok: true, patch: {} }
      : { ok: false, message: 'Enter the customer’s phone number.' };
  }
  const phone = normalizeCustomerPhone(draft);
  if (!phone) {
    return { ok: false, message: 'Enter a valid Australian number or include the international + prefix. Omit extensions.' };
  }

  try {
    const key = await crypto.subtle.importKey(
      'spki', Uint8Array.from(atob(publicKeySpki), ch => ch.charCodeAt(0)),
      { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'],
    );
    const encoder = new TextEncoder();
    const label = encoder.encode(`show-order-phone:v1:${year}:${orderId}`);
    const ciphertext = await crypto.subtle.encrypt({ name: 'RSA-OAEP', label }, key, encoder.encode(phone));
    const sealed = btoa(String.fromCharCode(...new Uint8Array(ciphertext)));
    return { ok: true, patch: { customerPhoneSealedV1: sealed } };
  } catch {
    return { ok: false, message: 'Unable to encrypt the phone number. No changes were saved. Reload over HTTPS and try again.' };
  }
}
