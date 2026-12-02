import { cloneElement, useId, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { dbSaveShowFields } from '@/lib/firebase';
import { activeYear } from '@/lib/showYear';
import { canonicalSize, changedFields, dateStatuses, isoDay, months, showSizes, type PlanningShow } from '@/lib/showPlanning';
import { toast } from 'sonner';

const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-sky-600';
function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-700">
    <label htmlFor={id}>{label}</label>{cloneElement(children, { id })}
  </div>;
}

export default function ShowPlanningEditor({ show, recordKey, dealers, onClose }: {
  show: PlanningShow; recordKey: string; dealers: string[];
  onClose: () => void;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState(() => ({
    dealership: show.dealership || '', showSize: canonicalSize(show.showSize) as string,
    showSizeEstimated: Boolean(show.showSizeEstimated), eventType: show.eventType || '',
    month2027: show.month2027 || '', startDate: isoDay(show.startDate), finishDate: isoDay(show.finishDate),
    dateStatus: show.dateStatus || '', eventOrganiser: show.eventOrganiser || '',
    street: show.siteLocation?.street || '', suburb: show.siteLocation?.suburb || '', state: show.siteLocation?.state || '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (field: keyof typeof draft, value: string | boolean) => {
    setDraft(prev => ({ ...prev, [field]: value }));
    setError('');
  };
  const setDate = (field: 'startDate' | 'finishDate', value: string) => {
    setDraft(prev => ({ ...prev, [field]: value, dateStatus: 'Provisional' }));
    setError('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (draft.startDate && draft.finishDate && draft.finishDate < draft.startDate) {
      setError('The finish date must be on or after the start date.');
      return;
    }
    const proposed: Record<string, unknown> = {
      dealership: draft.dealership.trim(), eventOrganiser: draft.eventOrganiser.trim(),
      eventType: draft.eventType, showSize: draft.showSize, startDate: draft.startDate, finishDate: draft.finishDate,
      dateStatus: draft.startDate && draft.finishDate ? draft.dateStatus : '',
      'siteLocation/street': draft.street.trim(), 'siteLocation/suburb': draft.suburb.trim(),
      'siteLocation/state': draft.state.trim(),
    };
    if (activeYear === 2027) proposed.month2027 = draft.month2027;
    if (Boolean(show.showSizeEstimated) !== (Boolean(draft.showSize) && draft.showSizeEstimated)) {
      proposed.showSizeEstimated = Boolean(draft.showSize) && draft.showSizeEstimated;
    }
    // Keep native dates and size spelling on older records when editing an unrelated field.
    if (draft.startDate === isoDay(show.startDate)) delete proposed.startDate;
    if (draft.finishDate === isoDay(show.finishDate)) delete proposed.finishDate;
    if (draft.showSize === canonicalSize(show.showSize)) delete proposed.showSize;
    const changes = changedFields(show, proposed);
    if (!Object.keys(changes).length) { onClose(); return; }
    if (('startDate' in changes || 'finishDate' in changes) && draft.startDate && draft.finishDate) {
      changes.dateStatus = draft.dateStatus || 'Provisional';
    }
    setSaving(true);
    try {
      await dbSaveShowFields(recordKey, show, changes);
      toast.success('Show details saved');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save the show. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-xl p-0"
      onOpenAutoFocus={e => { e.preventDefault(); titleRef.current?.focus(); }}>
      <DialogHeader className="shrink-0 border-b px-5 py-4 text-left">
        <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">Edit show details</DialogTitle>
        <DialogDescription className="pr-3">{show.name}</DialogDescription>
      </DialogHeader>
      <form className="flex min-h-0 flex-col" onSubmit={save}>
        <div className="space-y-5 overflow-y-auto px-5 py-4">
        <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
          <Field label="Dealership"><Input list="planning-dealers" placeholder="Dealer TBC" value={draft.dealership} onChange={e => set('dealership', e.target.value)} /></Field>
          <datalist id="planning-dealers">{dealers.map(dealer => <option key={dealer} value={dealer} />)}</datalist>
          <Field label="Event type"><select className={selectClass} value={draft.eventType} onChange={e => set('eventType', e.target.value)}>
            <option value="">TBC</option>{['Show', 'Activation'].map(t => <option key={t}>{t}</option>)}
          </select></Field>
          <Field label="Show size"><select className={selectClass} value={draft.showSize} onChange={e => {
            setDraft(prev => ({ ...prev, showSize: e.target.value, showSizeEstimated: false }));
          }}><option value="">Size TBC</option>{showSizes.map(s => <option key={s}>{s}</option>)}</select></Field>
          <label className="flex items-center gap-2 self-end py-2 text-sm text-slate-600">
            <input type="checkbox" checked={draft.showSizeEstimated} disabled={!draft.showSize} onChange={e => set('showSizeEstimated', e.target.checked)} /> Estimated size
          </label>
        </div>
        <fieldset className="grid grid-cols-1 gap-3 border-t pt-3 min-[380px]:grid-cols-2">
          <legend className="pr-2 text-sm font-semibold text-slate-900">Schedule</legend>
          <Field label="Start date"><Input type="date" value={draft.startDate} onChange={e => setDate('startDate', e.target.value)} /></Field>
          <Field label="Finish date"><Input type="date" min={draft.startDate || undefined} value={draft.finishDate} onChange={e => setDate('finishDate', e.target.value)} /></Field>
          {activeYear === 2027 && <Field label="Planning month"><select className={selectClass} value={draft.month2027} onChange={e => set('month2027', e.target.value)}>
            <option value="">Month TBC</option>{months.map(month => <option key={month}>{month}</option>)}
          </select></Field>}
          <Field label="Date status"><select className={selectClass} disabled={!draft.startDate || !draft.finishDate}
            value={draft.startDate && draft.finishDate ? draft.dateStatus : ''} onChange={e => set('dateStatus', e.target.value)}>
            <option value="">{draft.startDate && draft.finishDate ? 'Scheduled' : 'Dates TBC'}</option>
            {dateStatuses.map(status => <option key={status}>{status}</option>)}
          </select></Field>
        </fieldset>
        <fieldset className="grid grid-cols-1 gap-3 border-t pt-3 min-[380px]:grid-cols-2">
          <legend className="pr-2 text-sm font-semibold text-slate-900">Event details</legend>
          <Field label="Event organiser"><Input value={draft.eventOrganiser} onChange={e => set('eventOrganiser', e.target.value)} /></Field>
          <Field label="Street"><Input value={draft.street} onChange={e => set('street', e.target.value)} /></Field>
          <Field label="Suburb or city"><Input value={draft.suburb} onChange={e => set('suburb', e.target.value)} /></Field>
          <Field label="State or region"><Input list="planning-states" value={draft.state} onChange={e => set('state', e.target.value)} /></Field>
          <datalist id="planning-states">{['ACT','NSW','NT','QLD','SA','TAS','VIC','WA','NZ'].map(state => <option key={state}>{state}</option>)}</datalist>
        </fieldset>
        </div>
        <div className="shrink-0 space-y-2 border-t bg-white px-5 py-3">
        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <DialogFooter className="flex-row justify-end gap-2"><Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button></DialogFooter>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
