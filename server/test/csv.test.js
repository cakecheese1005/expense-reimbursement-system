import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowsToCsv } from '../src/domain/csv.js';

test('CSV export contains headers and correctly quotes commas and quotes', () => {
  const csv = rowsToCsv([{
    id: 7,
    title: 'Delhi, client "visit"',
    owner_name: 'Ananya Singh',
    owner_email: 'ananya@example.com',
    submitted_at: '2026-12-01T10:00:00.000Z',
    approved_at: '2026-12-02T10:00:00.000Z',
    total_amount: '5400.00',
    status: 'approved',
  }]);
  assert.match(csv, /^\uFEFF"report_id","report_title"/);
  assert.match(csv, /"Delhi, client ""visit"""/);
  assert.match(csv, /"5400\.00","approved"/);
  assert.ok(csv.endsWith('\r\n'));
});

test('CSV protects spreadsheet consumers from formula injection', () => {
  const csv = rowsToCsv([{
    id: 1,
    title: '=HYPERLINK("https://bad.example")',
    owner_name: '+cmd',
    owner_email: 'employee@example.com',
    submitted_at: null,
    approved_at: null,
    total_amount: '1.00',
    status: 'approved',
  }]);
  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /"'\+cmd"/);
});

test('CSV with no approved reports still returns a header row', () => {
  const csv = rowsToCsv([]);
  assert.match(csv, /report_id/);
  assert.equal(csv.split('\r\n').length, 2);
});
