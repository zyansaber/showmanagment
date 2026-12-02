export const showSizes = ['Small', 'Medium', 'Large', 'Super'] as const;
export const dateStatuses = ['Published', 'Confirmed', 'Provisional', 'Check dates'] as const;
export const months = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

export type PlanningShow = {
  id: string;
  name: string;
  dealership?: string;
  startDate?: string;
  finishDate?: string;
  month2027?: string;
  dateStatus?: string;
  dateBasis?: string;
  showSize?: string;
  showSizeEstimated?: boolean;
  eventType?: string;
  eventOrganiser?: string;
  siteLocation?: Record<string, string>;
  status?: string;
  participationStatus?: string;
  teamMembers?: string[];
  showDuration?: number;
};

export type DirectoryShow = PlanningShow & {
  year?: number;
  handoverDealer?: string;
  target2024?: number; sales2024?: number;
  target2025?: number; sales2025?: number;
  target2026?: number; sales2026?: number;
  target2027?: number; sales2027?: number;
  caravansOnDisplay?: number;
  standSize?: string;
  layoutAddress?: string;
  sapExpenseCode?: string;
};

export function isoDay(value?: string) {
  if (typeof value !== 'string') return '';
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value.trim());
  if (!match) return '';
  const time = Date.parse(match[1] + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(match[1]) ? match[1] : '';
}

const dayLabel = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function showDates(show: PlanningShow): string {
  const start = isoDay(show.startDate), end = isoDay(show.finishDate);
  const label = (day: string) => dayLabel.format(new Date(day + 'T00:00:00Z'));
  if (start && end) {
    if (start === end) return label(start);
    if (start.slice(0, 7) === end.slice(0, 7)) return Number(start.slice(8)) + '–' + label(end);
    return label(start) + ' – ' + label(end);
  }
  if (start) return label(start) + ' · End TBC';
  if (end) return 'Start TBC · ' + label(end);
  return show.month2027 || 'Dates TBC';
}

export function dateState(show: PlanningShow): string {
  if (!isoDay(show.startDate) || !isoDay(show.finishDate)) {
    if (isoDay(show.startDate) || isoDay(show.finishDate)) return 'Partial dates';
    return show.month2027 ? 'Month only' : 'Dates TBC';
  }
  return show.dateStatus || 'Scheduled';
}

export function datesNeedReview(show: PlanningShow) {
  return !['Published', 'Confirmed', 'Scheduled'].includes(dateState(show));
}

export function showDateOrder(show: PlanningShow, year: number) {
  const day = isoDay(show.startDate) || isoDay(show.finishDate);
  if (day) return day;
  const month = months.indexOf(show.month2027 || '');
  return month >= 0 ? year + '-' + String(month + 1).padStart(2, '0') + '-32' : '9999';
}

export function overlapsDays(show: PlanningShow, first: string, last = first) {
  const start = isoDay(show.startDate), end = isoDay(show.finishDate);
  return Boolean((start || end) && (start || end) <= last && (end || start) >= first);
}

export function timelineStatus(show: PlanningShow, today: string) {
  if ((show.participationStatus === 'Not Held' || show.status === 'Not Held') && !Object.values(show.teamMembers || {}).some(Boolean)) return 'Not Held';
  if (show.status === 'Completed' || show.status === 'Finished') return show.status;
  const start = isoDay(show.startDate), end = isoDay(show.finishDate);
  if (end && end < today) return 'Finished';
  if (start && start > today) return 'Not Started';
  if (start && (!end || today <= end)) return 'In Progress';
  return show.status === 'Not Held' ? 'Not Started' : show.status || 'Not Started';
}

export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function canonicalSize(value?: string) {
  return showSizes.find(size => size.toLowerCase() === value?.toLowerCase()) ||
    (value?.toLowerCase() === 'supershow' ? 'Super' : '');
}

// A transaction applies only fields the editor actually changed. Related dates and
// their confirmation belong to the same range and must be checked together.
type Fields = Record<string, unknown>;
function readField(record: Fields, path: string) {
  const [field, child] = path.split('/');
  return child ? (record[field] as Fields | undefined)?.[child] : record[field];
}
const equal = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

export function changedFields(before: Fields, proposed: Fields) {
  return Object.fromEntries(Object.entries(proposed).filter(([key, value]) => !equal(readField(before, key), value)));
}

export function mergeShowFields(before: Fields, current: Fields, changes: Fields): Fields {
  const datesChanged = 'startDate' in changes || 'finishDate' in changes;
  const protectedKeys = new Set(Object.keys(changes));
  if (datesChanged || 'dateStatus' in changes) {
    for (const key of ['startDate', 'finishDate', 'dateStatus']) protectedKeys.add(key);
  }
  for (const key of protectedKeys) {
    const live = readField(current, key);
    if (!equal(live, readField(before, key)) && !(key in changes && equal(live, changes[key]))) {
      throw new Error('Another person updated these details. Refresh the page to see their changes before editing again.');
    }
  }
  const result = { ...current };
  for (const [path, value] of Object.entries(changes)) {
    const [key, child] = path.split('/');
    if (child) result[key] = { ...(result[key] as Fields), [child]: value };
    else result[key] = value;
  }
  if (datesChanged || 'dateStatus' in changes) {
    const start = isoDay(result.startDate as string), end = isoDay(result.finishDate as string);
    if ((result.startDate && !start) || (result.finishDate && !end)) throw new Error('Enter a valid calendar date.');
    if (start && end && start > end) throw new Error('The finish date must be on or after the start date.');
    if (datesChanged) {
      result.showDuration = start && end ? (Date.parse(end) - Date.parse(start)) / 86400000 + 1 : null;
      // The original spreadsheet source applies only to its original dates.
      result.dateBasis = null;
      result.dateStatus = start && end ? changes.dateStatus || 'Provisional' : null;
    }
    if ((!start || !end) && result.dateStatus) throw new Error('Fill in both dates before confirming the range.');
  }
  return result;
}
