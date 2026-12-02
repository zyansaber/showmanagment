import { activeYear, targetField, salesField } from '@/lib/showYear';
import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Link } from 'react-router-dom';
import { useShowDirectory } from '@/hooks/useShowDirectory';
import ShowSizeTag from '@/components/ShowSizeTag';
import ShowPlanningEditor from '@/components/ShowPlanningEditor';
import { dateState, datesNeedReview, isoDay, localDay, overlapsDays, showDateOrder, showDates, timelineStatus } from '@/lib/showPlanning';
import { Calendar as CalendarIcon, Pencil, Search } from 'lucide-react';
import { format, parseISO, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, addMonths, subMonths } from 'date-fns';
import { dbGet } from '@/lib/firebase';
import type { DirectoryShow as Show } from '@/lib/showPlanning';
import type { ShowTask } from '@/types';
import AustraliaMap from '@/components/AustraliaMap';
import { Input } from '@/components/ui/input';

export default function ShowCalendar() {
  const { shows, keys, loading, error } = useShowDirectory();
  const [editing, setEditing] = useState<Show | null>(null);
  const [agendaView, setAgendaView] = useState<'month' | 'year'>('month');
  const [currentMonth, setCurrentMonth] = useState<Date>(() => new Date().getFullYear() === activeYear ? new Date() : new Date(activeYear, 0, 1));
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [tasks, setTasks] = useState<ShowTask[]>([]);
  const [selectedState, setSelectedState] = useState<string>('All');
  const [selectedDealership, setSelectedDealership] = useState<string>('All');
  const [taskDialogShowId, setTaskDialogShowId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMapVisible, setIsMapVisible] = useState(false);

  useEffect(() => {
    dbGet('showTasks').then(data => setTasks(Object.values(data || {}))).catch(err => console.error('Error loading show tasks:', err));
  }, []);

  const isValidNumber = (value: number | string | undefined): boolean => {
    if (value === undefined || value === null) return false;
    if (typeof value === 'string') {
      const trimmed = value.trim().toLowerCase();
      if (trimmed === 'n/a' || trimmed === '' || trimmed === 'na') return false;
    }
    if (typeof value === 'number') {
      return value > 0 && isFinite(value);
    }
    const num = Number(value);
    return !isNaN(num) && num > 0 && isFinite(num);
  };

  const isValidState = (state: string | undefined): boolean => {
    if (!state || typeof state !== 'string') return false;
    const trimmed = state.trim().toLowerCase();
    return trimmed !== 'n/a' && trimmed !== '' && trimmed !== 'na';
  };

  const validShows = useMemo(() => shows.filter(show => show.name), [shows]);

  const dealershipOptions = useMemo(() => {
    const uniqueDealers = new Set(
      validShows
        .map((show) => (typeof show.dealership === 'string' ? show.dealership.trim() : ''))
        .filter((dealer) => dealer)
    );
    return ['All', ...Array.from(uniqueDealers).sort((a, b) => a.localeCompare(b))];
  }, [validShows]);

  const searchedShows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return validShows.filter((show) => {
      try {
        const matchesState = selectedState === 'All' || show.siteLocation?.state === selectedState;
        const dealerValue = typeof show.dealership === 'string' ? show.dealership.trim() : '';
        const matchesDealer = selectedDealership === 'All' || (dealerValue || 'Dealer TBC') === selectedDealership;
        if (!matchesState || !matchesDealer) return false;

        if (!query) return true;
        const searchable = [
          show.name,
          show.dealership,
          show.handoverDealer,
          show.siteLocation?.suburb,
          show.siteLocation?.state,
          show.siteLocation?.street,
          show.siteLocation?.postcode,
          show.siteLocation?.number,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return searchable.includes(query);
      } catch {
        return false;
      }
    });
  }, [validShows, searchQuery, selectedState, selectedDealership]);

  const sortedShows = useMemo(() => [...searchedShows].sort((a, b) =>
    showDateOrder(a, activeYear).localeCompare(showDateOrder(b, activeYear)) || a.name.localeCompare(b.name)
  ), [searchedShows]);
  const dated = sortedShows.filter(show => isoDay(show.startDate) || isoDay(show.finishDate));
  const pending = sortedShows.filter(show => !isoDay(show.startDate) && !isoDay(show.finishDate));

  const showTaskSummary = useMemo(() => {
    return tasks.reduce((acc, task) => {
      const eventId = typeof task.eventId === 'string' ? task.eventId.trim() : '';
      if (!eventId) return acc;
      if (!acc[eventId]) {
        acc[eventId] = { total: 0, completed: 0 };
      }
      acc[eventId].total += 1;
      if (task.status === 'Done') {
        acc[eventId].completed += 1;
      }
      return acc;
    }, {} as Record<string, { total: number; completed: number }>);
  }, [tasks]);

  const tasksByShow = useMemo(() => {
    return tasks.reduce((acc, task) => {
      const eventId = typeof task.eventId === 'string' ? task.eventId.trim() : '';
      if (!eventId) return acc;
      if (!acc[eventId]) acc[eventId] = [];
      acc[eventId].push(task);
      return acc;
    }, {} as Record<string, ShowTask[]>);
  }, [tasks]);

  const getTaskCompletion = (showId?: string) => {
    if (!showId) return null;
    const summary = showTaskSummary[showId];
    if (!summary || summary.total === 0) return null;
    const percent = Math.round((summary.completed / summary.total) * 100);
    return {
      percent,
      label: `${summary.completed}/${summary.total} tasks complete`,
    };
  };

  const activeShow = useMemo(
    () => shows.find((show) => show.id === taskDialogShowId) || null,
    [shows, taskDialogShowId]
  );
  const activeShowTasks = taskDialogShowId ? tasksByShow[taskDialogShowId] || [] : [];
  const sortedActiveShowTasks = useMemo(() => {
    return [...activeShowTasks].sort((a, b) => {
      const aDate = a.dueDate ? parseISO(a.dueDate) : null;
      const bDate = b.dueDate ? parseISO(b.dueDate) : null;
      if (aDate && bDate) return aDate.getTime() - bDate.getTime();
      if (aDate) return -1;
      if (bDate) return 1;
      return a.taskName.localeCompare(b.taskName);
    });
  }, [activeShowTasks]);

  const statusBadgeStyles: Record<string, string> = {
    'Not Started': 'bg-slate-100 text-slate-700',
    Completed: 'bg-emerald-100 text-emerald-700',
    'In Progress': 'bg-blue-100 text-blue-700',
    Finished: 'bg-emerald-100 text-emerald-700',
    'Not Held': 'bg-amber-100 text-amber-800',
  };

  const stateStats = validShows.reduce((acc, show) => {
    try {
      const state = show.siteLocation?.state;
      if (!isValidState(state)) return acc;

      if (!acc[state]) {
        acc[state] = { shows: 0, totalSales: 0, totalDays: 0 };
      }
      acc[state].shows += 1;

      if (isValidNumber((activeYear === 2027 ? show[salesField] : show.sales2025))) {
        acc[state].totalSales += Number((activeYear === 2027 ? show[salesField] : show.sales2025));
      }

      if (show.showDuration && isValidNumber(show.showDuration)) {
        acc[state].totalDays += Number(show.showDuration);
      }
    } catch (error) {
      console.error('Error processing show stats:', error);
    }
    return acc;
  }, {} as Record<string, { shows: number; totalSales: number; totalDays: number }>);

  const states = Object.keys(stateStats).sort();

  // Generate calendar days
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const today = localDay();
  const showsOnDate = selectedDate ? dated.filter(show => overlapsDays(show, localDay(selectedDate))) : [];
  const fullYearView = agendaView === 'year' || Boolean(searchQuery.trim());
  const displayedShows = selectedDate ? showsOnDate : fullYearView ? dated :
    dated.filter(show => overlapsDays(show, localDay(monthStart), localDay(monthEnd)));
  const hasShowOnDate = (date: Date) => dated.some(show => overlapsDays(show, localDay(date)));
  const agendaTitle = selectedDate ? format(selectedDate, 'd MMMM yyyy') :
    fullYearView ? `Full year · ${activeYear}` : format(currentMonth, 'MMMM yyyy');

  const renderShow = (show: Show) => {
    const status = timelineStatus(show, today);
    const certainty = dateState(show);
    const completion = getTaskCompletion(show.id);
    const location = [show.siteLocation?.suburb, show.siteLocation?.state].filter(isValidState).join(', ');
    const sales = activeYear === 2027 ? show[salesField] : show.sales2025;
    const target = activeYear === 2027 ? show[targetField] : show.target2025;
    return <li key={show.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Link to={'/show/' + show.id + '?year=' + activeYear} className="font-semibold text-slate-950 hover:text-teal-800 hover:underline">{show.name}</Link>
          <p className="mt-0.5 text-sm text-slate-600">{[show.dealership || 'Dealer TBC', location].filter(Boolean).join(' · ')}</p>
        </div>
        <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={'Edit details for ' + show.name} onClick={() => setEditing(show)}><Pencil className="h-4 w-4" /></Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 text-slate-700"><CalendarIcon className="h-3.5 w-3.5" />{showDates(show)}</span>
        {certainty !== 'Dates TBC' && <span title={show.dateBasis} className={datesNeedReview(show) ? 'text-amber-800' : 'text-slate-500'}>{certainty}</span>}
        <ShowSizeTag size={show.showSize} estimated={show.showSizeEstimated} />
        <Badge className={statusBadgeStyles[status]}>{status}</Badge>
      </div>
      {(show.handoverDealer || isValidNumber(sales) || isValidNumber(target) || isValidNumber(show.caravansOnDisplay)) && <p className="text-xs text-slate-600">
        {[show.handoverDealer && 'Handover dealer · ' + show.handoverDealer,
          (isValidNumber(sales) || isValidNumber(target)) && `Sales ${sales || 0} / ${target || '—'}`,
          isValidNumber(show.caravansOnDisplay) && show.caravansOnDisplay + ' caravans'].filter(Boolean).join(' · ')}
      </p>}
      {completion && <button className="text-sm font-medium text-teal-800 hover:underline" onClick={() => setTaskDialogShowId(show.id)}>
        Show tasks · {completion.label} ({completion.percent}%)
      </button>}
    </li>;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-lg text-gray-600">Loading show calendar...</div>
      </div>
    );
  }
  
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-semibold tracking-tight text-slate-900">{activeYear} Show Calendar</h2>
      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-white p-4">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input aria-label="Search calendar" value={searchQuery} onChange={e => { setSearchQuery(e.target.value); setSelectedDate(null); }}
            placeholder="Search shows or dealerships" className="pl-9" />
        </div>
        <select aria-label="Filter by state" value={selectedState} onChange={e => setSelectedState(e.target.value)} className="h-10 max-w-full rounded-md border bg-white px-3 text-sm">
          <option value="All">All regions</option>{states.map(state => <option key={state}>{state}</option>)}
        </select>
        <select aria-label="Filter by dealership" value={selectedDealership} onChange={e => setSelectedDealership(e.target.value)} className="h-10 max-w-full rounded-md border bg-white px-3 text-sm">
          <option value="All">All dealerships</option>{dealershipOptions.slice(1).map(dealer => <option key={dealer}>{dealer}</option>)}
          {validShows.some(show => !show.dealership?.trim()) && <option>Dealer TBC</option>}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>
                {format(currentMonth, 'MMMM yyyy')}
              </CardTitle>
              <div className="flex gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Previous month" disabled={currentMonth.getMonth() === 0} onClick={() => { setSelectedDate(null); setCurrentMonth(subMonths(currentMonth, 1)); }}
                >
                  ←
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Next month" disabled={currentMonth.getMonth() === 11} onClick={() => { setSelectedDate(null); setCurrentMonth(addMonths(currentMonth, 1)); }}
                >
                  →
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-1">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="text-center text-xs font-semibold text-gray-600 py-2">
                  {day}
                </div>
              ))}

              {/* Empty cells for days before month starts */}
              {Array.from({ length: monthStart.getDay() }).map((_, i) => (
                <div key={`empty-${i}`} className="aspect-square" />
              ))}

              {/* Calendar days */}
              {daysInMonth.map(day => {
                const hasShow = hasShowOnDate(day);
                const isSelected = selectedDate && isSameDay(day, selectedDate);

                return (
                  <button
                    key={day.toISOString()}
                    aria-label={format(day, 'd MMMM yyyy') + (hasShow ? ', shows scheduled' : '')} aria-pressed={Boolean(isSelected)}
                    onClick={() => setSelectedDate(day)}
                    className={`
                      aspect-square flex items-center justify-center rounded-lg text-sm font-medium
                      transition-all duration-200
                      ${hasShow ? 'bg-blue-500 text-white hover:bg-blue-600' : 'hover:bg-gray-100'}
                      ${isSelected ? 'ring-2 ring-blue-700 ring-offset-2' : ''}
                    `}
                  >
                    {format(day, 'd')}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 space-y-2">
              <h3 className="font-semibold text-sm">Legend</h3>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-blue-500" />
                <span className="text-xs">Show Date</span>
              </div>
            </div>

            {selectedDate && (
              <div className="mt-4 space-y-2">
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                  <p className="text-sm font-semibold text-blue-900">
                    {showsOnDate.length} show{showsOnDate.length === 1 ? '' : 's'} on {format(selectedDate, 'MMM dd, yyyy')}
                  </p>
                </div>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setSelectedDate(null)}>
                  Clear date filter
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-xl">{agendaTitle} <span className="text-sm font-normal text-slate-500">· {displayedShows.length} shows</span></CardTitle>
              <div className="flex gap-1 rounded-md bg-slate-100 p-1" role="group" aria-label="Agenda period">
                {(['month', 'year'] as const).map(view => <button type="button" key={view} aria-pressed={!selectedDate && (fullYearView ? 'year' : 'month') === view}
                  onClick={() => { setAgendaView(view); setSelectedDate(null); if (view === 'month') setSearchQuery(''); }}
                  className={'rounded px-3 py-1 text-sm ' + (!selectedDate && (fullYearView ? 'year' : 'month') === view ? 'bg-white font-semibold shadow-sm' : 'text-slate-600')}>
                  {view === 'month' ? 'Month' : 'Full year'}
                </button>)}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {displayedShows.length ? <ul className="max-h-[600px] divide-y overflow-y-auto pr-1">{displayedShows.map(renderShow)}</ul>
              : <p className="py-6 text-center text-sm text-slate-600">No dated shows match this selection.</p>}
          </CardContent>
        </Card>
      </div>

      {pending.length > 0 && <Card>
        <CardHeader><CardTitle className="text-xl">Dates to be confirmed <span className="text-sm font-normal text-slate-500">· {pending.length} shows</span></CardTitle>
          <p className="text-sm text-slate-600">These {activeYear} shows are waiting for exact dates.</p></CardHeader>
        <CardContent><ul className="divide-y">{pending.map(renderShow)}</ul></CardContent>
      </Card>}
      {editing && <ShowPlanningEditor key={editing.id} show={editing} recordKey={keys.get(editing.id) || editing.id} dealers={dealershipOptions.slice(1)}
        onClose={() => setEditing(null)} />}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle>Show Distribution</CardTitle>
            <Button
              variant={isMapVisible ? 'default' : 'outline'}
              size="sm"
              onClick={() => setIsMapVisible((prev) => !prev)}
            >
              {isMapVisible ? 'Hide Map' : 'Show Map'}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground max-w-xl">
            Click on a state or New Zealand to focus the list above. The fill intensity reflects how many shows are
            recorded for that region.
          </p>
        </CardHeader>
        {isMapVisible && (
          <CardContent>
            <AustraliaMap
              stateStats={stateStats}
              onStateClick={(state) => setSelectedState(state)}
              selectedState={selectedState}
            />
          </CardContent>
        )}
      </Card>

      <Dialog
        open={!!taskDialogShowId}
        onOpenChange={(open) => {
          if (!open) setTaskDialogShowId(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {activeShow?.name || 'Show Tasks'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              {sortedActiveShowTasks.length} task{sortedActiveShowTasks.length === 1 ? '' : 's'} scheduled
            </div>
            {sortedActiveShowTasks.length > 0 ? (
              <div className="space-y-3 max-h-[360px] overflow-y-auto pr-2">
                {sortedActiveShowTasks.map((task) => (
                  <div key={task.taskId} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-900">{task.taskName}</p>
                        <p className="text-xs text-slate-500">{task.stage}</p>
                      </div>
                      <Badge className="bg-slate-100 text-slate-700">{task.status}</Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                      <span>Start: {task.startDate || 'TBD'}</span>
                      <span>Due: {task.dueDate || 'TBD'}</span>
                      <span>{Math.round(task.percentComplete || 0)}% complete</span>
                    </div>
                    <div className="mt-2 h-2 w-full rounded-full bg-slate-200">
                      <div
                        className="h-2 rounded-full bg-emerald-500"
                        style={{ width: `${Math.min(Math.max(task.percentComplete || 0, 0), 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                No tasks for this show yet.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
