import { activeYear, targetField, salesField } from '@/lib/showYear';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AustraliaMap from '@/components/AustraliaMap';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import ShowPlanningEditor from '@/components/ShowPlanningEditor';
import ShowSizeTag from '@/components/ShowSizeTag';
import { useShowDirectory } from '@/hooks/useShowDirectory';
import { canonicalSize, changedFields, dateState, datesNeedReview, localDay, showDateOrder, showDates, showSizes, timelineStatus } from '@/lib/showPlanning';
import { ArrowDownWideNarrow, ArrowUpWideNarrow, CalendarDays, ChevronDown, Download, MapPin, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { dbRemove, dbSaveShowFields, dbSet, dbUpdate } from '@/lib/firebase';
import type { DirectoryShow as Show } from '@/lib/showPlanning';
import { toast } from 'sonner';

type StateStats = {
  shows: number;
  totalSales: number;
  totalDays: number;
};

const parseMetric = (value: number | string | undefined | null): number => {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    const normalised = trimmed.toLowerCase();
    if (normalised === 'n/a' || normalised === 'na') return 0;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  return 0;
};

const normaliseState = (state: string | undefined | null): string | null => {
  if (!state || typeof state !== 'string') return null;
  const trimmed = state.trim();
  if (!trimmed) return null;
  const normalised = trimmed.toLowerCase();
  if (normalised === 'n/a' || normalised === 'na') return null;
  return trimmed.toUpperCase();
};

export default function ShowManagement() {
  const navigate = useNavigate();
  const { shows, keys, loading, error } = useShowDirectory();
  const [editing, setEditing] = useState<Show | null>(null);
  const [focus, setFocus] = useState('All shows');
  const [size, setSize] = useState('');
  const today = localDay();
  const [selectedState, setSelectedState] = useState<string>('All');
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isCreatingShow, setIsCreatingShow] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<'name' | 'startDate'>('startDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [isDistributionMapVisible, setIsDistributionMapVisible] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeYear !== 2026) return;
    for (const show of shows) {
      const status = timelineStatus(show, today);
      if (status !== show.status) {
        dbUpdate(`shows/${keys.get(show.id)}`, { status }).catch(() => toast.error('Unable to update show status.'));
      }
    }
  }, [shows, keys, today]);

  const validShows = useMemo(() => shows.filter(show => Boolean(show.name)), [shows]);
  const dealerPending = (show: Show) => !show.dealership?.trim() || /^tbc$/i.test(show.dealership.trim());
  const dealers = Array.from(new Set(validShows.filter(s => !dealerPending(s)).map(s => s.dealership))).sort();
  const summaries = [
    { label: 'All shows', count: validShows.length },
    { label: 'Dates to confirm', count: validShows.filter(datesNeedReview).length },
    { label: 'Dealer TBC', count: validShows.filter(dealerPending).length },
  ];

  const stateStats = useMemo(() => {
    return validShows.reduce((acc, show) => {
      const state = normaliseState(show.siteLocation?.state);
      if (!state) return acc;

      if (!acc[state]) {
        acc[state] = { shows: 0, totalSales: 0, totalDays: 0 } as StateStats;
      }

      acc[state].shows += 1;

      const sales = parseMetric(activeYear === 2027 ? show[salesField] : show.sales2025);
      if (sales > 0) {
        acc[state].totalSales += sales;
      }

      const duration = parseMetric(show.showDuration);
      if (duration > 0) {
        acc[state].totalDays += duration;
      }

      return acc;
    }, {} as Record<string, StateStats>);
  }, [validShows]);

  const filteredShows = useMemo(() => {
    if (selectedState === 'All') return validShows;
    return validShows.filter(
      (show) => normaliseState(show.siteLocation?.state) === selectedState
    );
  }, [validShows, selectedState]);

  const fuzzyMatch = (query: string, text: string | undefined) => {
    if (!query || !text) return false;
    const lowerQuery = query.toLowerCase();
    const lowerText = text.toLowerCase();

    if (lowerText.includes(lowerQuery)) return true;

    let qi = 0;
    for (let i = 0; i < lowerText.length && qi < lowerQuery.length; i += 1) {
      if (lowerText[i] === lowerQuery[qi]) {
        qi += 1;
      }
    }

    return qi === lowerQuery.length;
  };

  const sortedShows = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const matching = filteredShows.filter(show =>
      (focus !== 'Dates to confirm' || datesNeedReview(show)) &&
      (focus !== 'Dealer TBC' || dealerPending(show)) &&
      (!size || canonicalSize(show.showSize) === size) &&
      (!query || [show.name, show.dealership, show.eventType, show.showSize, show.siteLocation?.suburb,
        show.siteLocation?.state, timelineStatus(show, today)].some(value => fuzzyMatch(query, value)))
    );
    const direction = sortDirection === 'asc' ? 1 : -1;
    return matching.sort((a, b) => {
      const order = sortKey === 'name' ? a.name.localeCompare(b.name)
        : showDateOrder(a, activeYear).localeCompare(showDateOrder(b, activeYear)) || a.name.localeCompare(b.name);
      return direction * order;
    });
  }, [filteredShows, focus, size, searchTerm, sortDirection, sortKey, today]);

  const handleDeleteShow = async (id: string | undefined, name?: string) => {
    if (!id) return;

    const confirmed = window.confirm(
      `Are you sure you want to delete the show "${name || 'Unnamed Show'}"? This action cannot be undone.`
    );

    if (!confirmed) return;

    try {
      await dbRemove(`shows/${keys.get(id) || id}`);
      toast.success('Show deleted successfully');
    } catch (err) {
      console.error('Error deleting show:', err);
      toast.error('Failed to delete show. Please try again.');
    }
  };

  const handleAddShow = async () => {
    setIsCreatingShow(true);
    try {
      const id = uuidv4();
      const newShow: Show = {
        id,
        name: 'New Show',
        year: activeYear,
        siteLocation: {
          number: '',
          street: '',
          suburb: '',
          postcode: '',
          state: '',
          country: '',
        },
        dealership: '',
        startDate: '',
        finishDate: '',
        showDuration: 0,
        target2024: 0,
        sales2024: 0,
        target2025: 0,
        sales2025: 0,
        [targetField]: 0,
        [salesField]: 0,
        eventOrganiser: '',
        caravansOnDisplay: 0,
        standSize: '',
        layoutAddress: '',
        sapExpenseCode: '',
        status: 'Not Started',
        teamMembers: [],
      };

      await dbSet(`shows/${id}`, newShow as unknown as Record<string, unknown>);
      toast.success('New show created. You can now add details.');
      navigate(`/show/${id}`);
    } catch (err) {
      console.error('Error creating show:', err);
      toast.error('Failed to create a new show. Please try again.');
    } finally {
      setIsCreatingShow(false);
    }
  };
  
  const csvHeaders = [
    'ID',
    'Name',
    'Dealership',
    'Site Number',
    'Street',
    'Suburb',
    'Postcode',
    'State',
    'Country',
    'Start Date',
    'Finish Date',
    'Show Duration',
    'Target 2024',
    'Sales 2024',
    'Target 2025',
    'Sales 2025',
    `Target ${activeYear}`,
    `Sales ${activeYear}`,
    'Event Organiser',
    'Caravans On Display',
    'Stand Size',
    'Layout Address',
    'SAP Expense Code',
    'Status',
    'Show Size', 'Event Type', 'Date Status', ...(activeYear === 2027 ? ['Planning Month'] : []),
  ];

  const escapeCsvValue = (value: unknown) => {
    if (value === null || value === undefined) return '""';
    const stringValue = String(value);
    const escaped = stringValue.replace(/"/g, '""');
    return `"${escaped}"`;
  };

  const handleDownloadCsv = () => {
    if (shows.length === 0) {
      toast.info('No shows available to export');
      return;
    }

    setIsExporting(true);

    try {
      const rows = shows.map((show) => [
        show.id,
        show.name,
        show.dealership,
        show.siteLocation?.number,
        show.siteLocation?.street,
        show.siteLocation?.suburb,
        show.siteLocation?.postcode,
        show.siteLocation?.state,
        show.siteLocation?.country,
        show.startDate,
        show.finishDate,
        show.showDuration,
        show.target2024,
        show.sales2024,
        show.target2025,
        show.sales2025,
        show[targetField],
        show[salesField],
        show.eventOrganiser,
        show.caravansOnDisplay,
        show.standSize,
        show.layoutAddress,
        show.sapExpenseCode,
        show.status, show.showSize, show.eventType, show.dateStatus,
        ...(activeYear === 2027 ? [show.month2027] : []),
      ]);

      const csvContent = [
        csvHeaders.map(escapeCsvValue).join(','),
        ...rows.map((row) => row.map(escapeCsvValue).join(',')),
      ].join('\n');

      const blob = new Blob([`\ufeff${csvContent}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'shows.csv';
      link.click();
      URL.revokeObjectURL(url);
      toast.success('Export complete. You can open the CSV directly in Excel.');
    } catch (err) {
      console.error('Error exporting shows:', err);
      toast.error('Export failed. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const parseCsvLine = (line: string) => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];

      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }

    result.push(current);
    return result.map((cell) => cell.trim());
  };

  const parseNumberCell = (value: string | undefined) => {
    if (!value) return undefined;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  function stripUndefined<T>(value: T): T {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return value;
    }

    return Object.entries(value).reduce((acc, [key, val]) => {
      if (val === undefined) return acc;

      if (val && typeof val === 'object' && !Array.isArray(val)) {
        const cleaned = stripUndefined(val);
        if (Object.keys(cleaned).length === 0) return acc;
        acc[key as keyof T] = cleaned as T[keyof T];
        return acc;
      }

      acc[key as keyof T] = val as T[keyof T];
      return acc;
    }, {} as T);
  }
  
  const applyCsvUpdate = async (file: File) => {
    setIsImporting(true);

    try {
      const text = await file.text();
      const lines = text
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        toast.error('File is empty or has an invalid format.');
        return;
      }

      const header = parseCsvLine(lines[0]);
      const headerIndex = Object.fromEntries(header.map((title, idx) => [title, idx]));

      if (!('ID' in headerIndex)) {
        toast.error('Missing the ID column. Please keep the ID column from the exported template.');
        return;
      }
      const existingShows = new Map(shows.map((show) => [show.id, show]));
      const updatedShows: Show[] = [];
      const failedIds: string[] = [];

      const updates = lines.slice(1).map((line) => parseCsvLine(line)).filter((cells) => cells.length > 1);

      const getCell = (key: (typeof csvHeaders)[number], cells: string[]) => {
        const index = headerIndex[key];
        if (index === undefined) return undefined;
        return cells[index];
      };

      const getUpdatedText = (key: (typeof csvHeaders)[number], cells: string[], fallback: string | undefined) => {
        const value = getCell(key, cells);
        if (value === undefined) return fallback;
        const trimmed = value.trim();
        return trimmed ? trimmed : fallback;
      };

      for (const cells of updates) {
        const id = getCell('ID', cells);
        if (!id) continue;

        const existing = existingShows.get(id);
        if (!existing) {
          failedIds.push(id);
          continue;
        }

        const updatedData: Show = {
          ...existing,
          id,
          name: getUpdatedText('Name', cells, existing.name),
          showSize: canonicalSize(getUpdatedText('Show Size', cells, existing.showSize)) || existing.showSize,
          eventType: getUpdatedText('Event Type', cells, existing.eventType),
          dateStatus: getUpdatedText('Date Status', cells, existing.dateStatus),
          ...(activeYear === 2027 ? { month2027: getUpdatedText('Planning Month', cells, existing.month2027) } : {}),
          dealership: getUpdatedText('Dealership', cells, existing.dealership),
          siteLocation: {
            ...(existing.siteLocation || {}),
            number: getUpdatedText('Site Number', cells, existing.siteLocation?.number || ''),
            street: getUpdatedText('Street', cells, existing.siteLocation?.street || ''),
            suburb: getUpdatedText('Suburb', cells, existing.siteLocation?.suburb || ''),
            postcode: getUpdatedText('Postcode', cells, existing.siteLocation?.postcode || ''),
            state: getUpdatedText('State', cells, existing.siteLocation?.state || ''),
            country: getUpdatedText('Country', cells, existing.siteLocation?.country || ''),
          },
          startDate: getUpdatedText('Start Date', cells, existing.startDate),
          finishDate: getUpdatedText('Finish Date', cells, existing.finishDate),
          showDuration: parseNumberCell(getCell('Show Duration', cells)) ?? existing.showDuration,
          target2024: parseNumberCell(getCell('Target 2024', cells)) ?? existing.target2024,
          sales2024: parseNumberCell(getCell('Sales 2024', cells)) ?? existing.sales2024,
          target2025: parseNumberCell(getCell('Target 2025', cells)) ?? existing.target2025,
          sales2025: parseNumberCell(getCell('Sales 2025', cells)) ?? existing.sales2025,
          [targetField]: parseNumberCell(getCell(`Target ${activeYear}`, cells)) ?? existing[targetField],
          [salesField]: parseNumberCell(getCell(`Sales ${activeYear}`, cells)) ?? existing[salesField],
          eventOrganiser: getUpdatedText('Event Organiser', cells, existing.eventOrganiser),
          caravansOnDisplay:
            parseNumberCell(getCell('Caravans On Display', cells)) ?? existing.caravansOnDisplay,
          standSize: getUpdatedText('Stand Size', cells, existing.standSize),
          layoutAddress: getUpdatedText('Layout Address', cells, existing.layoutAddress),
          sapExpenseCode: getUpdatedText('SAP Expense Code', cells, existing.sapExpenseCode),
          status: (getUpdatedText('Status', cells, existing.status) as Show['status']) || existing.status,
        };

        const cleanedData = stripUndefined(updatedData);

        const { siteLocation, ...fields } = cleanedData;
        const proposed = { ...fields, ...Object.fromEntries(Object.entries(siteLocation || {}).map(([k, v]) => ['siteLocation/' + k, v])) };
        const changes = changedFields(existing, proposed);
        if (!Object.keys(changes).length) continue;
        if ('showSize' in changes) changes.showSizeEstimated = false;
        await dbSaveShowFields(keys.get(id) || id, existing, changes);
        updatedShows.push(cleanedData);
        existingShows.set(id, cleanedData);
      }

      if (updatedShows.length > 0) {
        toast.success(`Updated ${updatedShows.length} record(s).`);
      } else {
        toast.info('No records were updated.');
      }

      if (failedIds.length > 0) {
        toast.warning(`The following IDs were not found: ${failedIds.join(', ')}`);
      }
    } catch (err) {
      console.error('Error importing CSV:', err);
      toast.error('Import failed. Please confirm the CSV format and try again.');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUploadClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  
  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center text-gray-600">
        Loading show data...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) applyCsvUpdate(file);
        }}
      />

      {error && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="py-3 text-sm text-red-700">
            {error}
          </CardContent>
        </Card>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-900 px-5 py-6 text-white shadow-sm sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-teal-200">
              <CalendarDays className="h-4 w-4" /> {activeYear} show programme
            </p>
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Show Management</h2>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleAddShow} disabled={isCreatingShow} className="bg-teal-200 text-slate-950 hover:bg-teal-100">
              <Plus className="mr-1.5 h-4 w-4" />{isCreatingShow ? 'Creating…' : 'Add show'}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">Tools <ChevronDown className="ml-1.5 h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setIsDistributionMapVisible(v => !v)}><MapPin className="mr-2 h-4 w-4" />{isDistributionMapVisible ? 'Hide map' : 'Show map'}</DropdownMenuItem>
                <DropdownMenuItem disabled={isExporting} onSelect={handleDownloadCsv}><Download className="mr-2 h-4 w-4" />Export CSV</DropdownMenuItem>
                <DropdownMenuItem disabled={isImporting} onSelect={handleUploadClick}><Upload className="mr-2 h-4 w-4" />Import CSV by ID</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-1.5 sm:max-w-2xl sm:gap-3" aria-label="Filter by planning status">
          {summaries.map(({ label, count }) => (
            <button key={label} type="button" aria-pressed={focus === label} onClick={() => setFocus(label)}
              className={'rounded-lg border px-2 py-2.5 text-left transition focus-visible:outline-teal-200 sm:px-4 ' +
                (focus === label ? 'border-teal-300/70 bg-teal-200/10' : 'border-white/15 hover:bg-white/10')}>
              <span className="block text-xl font-semibold tabular-nums sm:text-2xl">{count}</span>
              <span className="block text-xs text-slate-200">{label}</span>
            </button>
          ))}
        </div>
      </section>

      {isDistributionMapVisible && <Card><CardHeader><CardTitle>Show distribution</CardTitle></CardHeader>
        <CardContent><AustraliaMap stateStats={stateStats} onStateClick={setSelectedState} selectedState={selectedState} /></CardContent>
      </Card>}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Show directory">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-4">
          <div className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input aria-label="Search shows or dealerships" placeholder="Search shows or dealerships" className="pl-9" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
          </div>
          <select aria-label="Filter by show size" className="h-10 rounded-md border bg-white px-2 text-sm" value={size} onChange={e => setSize(e.target.value)}>
            <option value="">All sizes</option>{showSizes.map(s => <option key={s}>{s}</option>)}
          </select>
          <select aria-label="Sort shows" className="h-10 rounded-md border bg-white px-2 text-sm" value={sortKey} onChange={e => setSortKey(e.target.value as typeof sortKey)}>
            <option value="startDate">Sort by date</option><option value="name">Sort by name</option>
          </select>
          <Button variant="outline" size="icon" aria-label="Reverse sort order" onClick={() => setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')}>
            {sortDirection === 'asc' ? <ArrowDownWideNarrow className="h-4 w-4" /> : <ArrowUpWideNarrow className="h-4 w-4" />}
          </Button>
          {selectedState !== 'All' && <Button variant="outline" onClick={() => setSelectedState('All')}>{selectedState} ×</Button>}
          <span aria-live="polite" className="ml-auto whitespace-nowrap text-xs text-slate-500">{sortedShows.length} shows</span>
        </div>

        <div aria-hidden="true" className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_7.5rem_10.5rem] gap-3 border-b bg-slate-50 px-5 py-3 text-xs font-semibold text-slate-600 xl:grid">
          <span>Show</span><span>Dealership</span><span>Dates</span><span>Show size</span><span className="text-right">Actions</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {sortedShows.map(show => {
            const status = timelineStatus(show, today);
            const dateLabel = dateState(show);
            const location = [show.siteLocation?.suburb, normaliseState(show.siteLocation?.state)].filter(Boolean).join(', ');
            return <li key={show.id} className="grid grid-cols-2 items-center gap-x-3 gap-y-2 px-4 py-4 hover:bg-slate-50/70 sm:px-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_7.5rem_10.5rem]">
              <div className="col-span-2 min-w-0 xl:col-span-1">
                <Link to={'/show/' + show.id + '?year=' + activeYear} className="font-semibold leading-snug text-slate-900 hover:text-teal-800 hover:underline">{show.name}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                  {show.eventType && <span>{show.eventType}</span>}{location && <span>{location}</span>}
                  <span className={status === 'Finished' || status === 'Completed' ? 'font-medium text-emerald-700' : ''}>{status}</span>
                  {(show[activeYear === 2027 ? salesField : 'sales2025'] > 0 || show[activeYear === 2027 ? targetField : 'target2025'] > 0) && <span>Sales {show[activeYear === 2027 ? salesField : 'sales2025'] || 0} / {show[activeYear === 2027 ? targetField : 'target2025'] || '—'}</span>}
                </div>
              </div>
              <div className={'text-sm ' + (dealerPending(show) ? 'text-amber-800' : 'text-slate-700')}><span className="block text-xs text-slate-500 xl:hidden">Dealership</span>{dealerPending(show) ? 'Dealer TBC' : show.dealership}</div>
              <div className="text-sm text-slate-800"><span className="block text-xs text-slate-500 xl:hidden">Dates</span>{showDates(show)}
                {dateLabel !== 'Dates TBC' && <span title={show.dateBasis} className={'block text-xs ' + (datesNeedReview(show) ? 'text-amber-800' : 'text-slate-500')}>{dateLabel}</span>}
              </div>
              <ShowSizeTag size={show.showSize} estimated={show.showSizeEstimated} />
              <div className="flex justify-end gap-1">
                <Button variant="outline" size="sm" aria-label={'Edit details for ' + show.name} onClick={() => setEditing(show)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit details</Button>
                <Button variant="ghost" size="sm" className="px-1.5 text-slate-400 hover:text-red-700" aria-label={'Delete ' + show.name} onClick={() => handleDeleteShow(show.id, show.name)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </li>;
          })}
        </ul>
        {!sortedShows.length && <p className="px-4 py-12 text-center text-sm text-slate-500">No shows match these filters.</p>}
      </section>
      {editing && <ShowPlanningEditor key={editing.id} show={editing} recordKey={keys.get(editing.id) || editing.id}
        dealers={dealers} onClose={() => setEditing(null)} />}
    </div>
  );
}
