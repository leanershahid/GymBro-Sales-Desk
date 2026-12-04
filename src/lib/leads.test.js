import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueState, phoneDigits, toCsv, waitingMinutes, relative } from './leads.js';
import { fillTemplate } from './templates.js';

const now = Date.parse('2026-12-04T10:00:00Z');

test('phone digits add +91 to 10-digit numbers and drop a leading 0', () => {
  assert.equal(phoneDigits('90000 00000'), '919000000000');
  assert.equal(phoneDigits('09000000000'), '919000000000');
  assert.equal(phoneDigits('+44 20 7946 0958'), '442079460958');
});

test('due state: overdue, today, later, closed', () => {
  assert.equal(dueState({ status: 'Contacted', nextFollowUpAt: '2026-12-04T09:00:00Z' }, now), 'overdue');
  assert.equal(dueState({ status: 'Contacted', nextFollowUpAt: '2026-12-04T10:30:00Z' }, now), 'today');
  assert.equal(dueState({ status: 'Contacted', nextFollowUpAt: '2026-12-20T10:00:00Z' }, now), 'later');
  assert.equal(dueState({ status: 'Lost', nextFollowUpAt: '2026-12-04T09:00:00Z' }, now), 'none');
});

test('waiting minutes only for uncontacted new leads', () => {
  assert.equal(waitingMinutes({ status: 'New', createdAt: '2026-12-04T09:48:00Z' }, now), 12);
  assert.equal(waitingMinutes({ status: 'New', createdAt: '2026-12-04T09:48:00Z', lastContactedAt: '2026-12-04T09:50:00Z' }, now), null);
  assert.equal(waitingMinutes({ status: 'Contacted', createdAt: '2026-12-04T09:48:00Z' }, now), null);
});

test('relative times', () => {
  assert.equal(relative('2026-12-04T09:30:00Z', now), '30 min ago');
  assert.equal(relative('2026-12-06T10:00:00Z', now), 'in 2 d');
});

test('CSV quotes cells and neutralises formulas', () => {
  const csv = toCsv([{ firstName: '=HYPERLINK("x")', company: 'Iron "Den"', status: 'Qualified' }]);
  const row = csv.split('\r\n')[1];
  assert.ok(row.startsWith(`"'=HYPERLINK(""x"")"`));
  assert.ok(row.includes('"Iron ""Den"""'));
  assert.ok(row.includes('"Demo booked"'));
});

test('templates fill name, gym and sender', () => {
  const text = fillTemplate('Hi {name}, {me} here about {gym}', { lead: { firstName: 'Arjun', company: 'Iron Den' }, me: 'Asha' });
  assert.equal(text, 'Hi Arjun, Asha here about Iron Den');
  assert.equal(fillTemplate('Hi {name} ({gym})', { lead: {} }), 'Hi there (your gym)');
});
