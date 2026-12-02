import { canonicalSize } from '@/lib/showPlanning';

const colours = {
  Small: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Medium: 'border-amber-200 bg-amber-50 text-amber-900',
  Large: 'border-sky-200 bg-sky-50 text-sky-800',
  Super: 'border-violet-200 bg-violet-50 text-violet-800',
};

export default function ShowSizeTag({ size, estimated }: { size?: string; estimated?: boolean }) {
  const label = canonicalSize(size);
  return (
    <span title={estimated ? 'Estimated show size' : 'Show size'}
      className={'inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ' +
        (label ? colours[label] : 'border-slate-200 bg-slate-50 text-slate-600')}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {label || 'Size TBC'}{estimated && label && <span className="text-[10px] font-normal">est.</span>}
    </span>
  );
}
