import assert from 'node:assert/strict';
import test from 'node:test';
import { changedFields, datesNeedReview, mergeShowFields, overlapsDays, showDateOrder, showDates, timelineStatus } from '../src/lib/showPlanning.ts';

const show = { id: 'event', name: 'Show', startDate: '2027-04-29', finishDate: '2027-05-02', dateStatus: 'Published' };

test('partial and month-only shows stay visible without occupying invented days', () => {
  const pending = { name: 'Pending', month2027: 'June' };
  assert.equal(showDates(pending), 'June');
  assert.ok(datesNeedReview(pending));
  assert.equal(overlapsDays(pending, '2027-06-01'), false);
  assert.ok(showDateOrder(pending, 2027) < showDateOrder({ name: 'July', startDate: '2027-07-01' }, 2027));
  assert.ok(overlapsDays({ startDate: show.startDate }, show.startDate));
  assert.equal(overlapsDays({ startDate: show.startDate }, '2027-04-30'), false);
});

test('completed, cross-month and final-day events remain on the calendar', () => {
  assert.ok(overlapsDays(show, '2027-05-01'));
  assert.equal(timelineStatus(show, '2027-05-02'), 'In Progress');
  assert.equal(timelineStatus(show, '2027-05-03'), 'Finished');
  assert.equal(timelineStatus({ ...show, status: 'Completed' }, '2027-04-01'), 'Completed');
});

test('two editors can add different details and cannot unknowingly overwrite each other', () => {
  const before = { ...show, siteLocation: { suburb: 'Main' } };
  const simultaneous = { ...before, siteLocation: { suburb: 'Main', street: 'New Street' }, target2027: 8 };
  const changes = changedFields(before, { 'siteLocation/suburb': 'East', 'dealership': 'Frankston', startDate: show.startDate });
  const saved = mergeShowFields(before, simultaneous, changes);
  assert.deepEqual(saved.siteLocation, { suburb: 'East', street: 'New Street' });
  assert.equal(saved.target2027, 8);
  assert.equal(saved.dateStatus, 'Published');
  assert.throws(() => mergeShowFields(before, { ...before, dealership: 'Geelong' }, changes), /Another person/);
  assert.throws(() => mergeShowFields(show, { ...show, finishDate: '2027-05-03' }, { startDate: '2027-04-30' }), /Another person/);
});

test('date edits update the inclusive duration and can remain partial or be confirmed', () => {
  assert.equal(mergeShowFields(show, show, { startDate: '2027-05-01' }).showDuration, 2);
  const sameDay = mergeShowFields(show, show, { startDate: '2027-05-02', dateStatus: 'Confirmed' });
  assert.equal(sameDay.showDuration, 1);
  assert.equal(sameDay.dateStatus, 'Confirmed');
  assert.equal(mergeShowFields(show, show, { finishDate: '' }).dateStatus, null);
  assert.throws(() => mergeShowFields(show, show, { finishDate: '2027-04-28' }), /finish date/);
  assert.throws(() => mergeShowFields(show, show, { finishDate: '2027-02-30' }), /valid calendar date/);
});
