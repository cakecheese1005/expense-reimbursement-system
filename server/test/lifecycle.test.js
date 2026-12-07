import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTransition, checkEditable, checkArchive, REFUSAL } from '../src/domain/lifecycle.js';

const employee = { id: 1, role: 'employee' };
const approver = { id: 2, role: 'approver' };
const otherApprover = { id: 3, role: 'approver' };

const report = (over = {}) => ({
  ownerId: 1,
  status: 'draft',
  lineCount: 2,
  archived: false,
  approverIds: [],
  ...over,
});

test('owner submits a draft with lines', () => {
  const r = checkTransition({ action: 'submit', report: report(), actor: employee });
  assert.deepEqual(r, { ok: true, from: 'draft', to: 'submitted' });
});

test('cannot submit an empty report', () => {
  const r = checkTransition({ action: 'submit', report: report({ lineCount: 0 }), actor: employee });
  assert.equal(r.code, REFUSAL.EMPTY_REPORT);
});

test('only the owner can submit, even an approver', () => {
  const r = checkTransition({ action: 'submit', report: report(), actor: approver });
  assert.equal(r.code, REFUSAL.NOT_OWNER);
});

test('employee cannot approve', () => {
  const r = checkTransition({ action: 'approve', report: report({ ownerId: 9, status: 'submitted' }), actor: employee });
  assert.equal(r.code, REFUSAL.NOT_APPROVER);
});

test('approver cannot approve, reject or pay their own report', () => {
  const own = { ownerId: approver.id };
  for (const [action, status] of [['approve', 'submitted'], ['reject', 'submitted'], ['pay', 'approved']]) {
    const r = checkTransition({ action, report: report({ ...own, status }), actor: approver, reason: 'x' });
    assert.equal(r.code, REFUSAL.OWN_REPORT, action);
  }
});

test('own-report refusal wins over wrong-status so the reason is clear', () => {
  const r = checkTransition({ action: 'approve', report: report({ ownerId: 2, status: 'draft' }), actor: approver });
  assert.equal(r.code, REFUSAL.OWN_REPORT);
});

test('another approver can approve a submitted report', () => {
  const r = checkTransition({ action: 'approve', report: report({ ownerId: 2, status: 'submitted' }), actor: otherApprover });
  assert.deepEqual(r, { ok: true, from: 'submitted', to: 'approved' });
});

test('reject needs a non-blank reason and goes back to draft', () => {
  const sub = report({ status: 'submitted' });
  assert.equal(checkTransition({ action: 'reject', report: sub, actor: approver, reason: '  ' }).code, REFUSAL.REASON_REQUIRED);
  assert.deepEqual(checkTransition({ action: 'reject', report: sub, actor: approver, reason: 'missing receipt' }), {
    ok: true,
    from: 'submitted',
    to: 'draft',
  });
});

test('illegal jumps are refused with an explanation', () => {
  const r = checkTransition({ action: 'pay', report: report({ status: 'submitted' }), actor: approver });
  assert.equal(r.code, REFUSAL.WRONG_STATUS);
  assert.match(r.message, /only Approved reports/);
  assert.equal(checkTransition({ action: 'approve', report: report({ status: 'paid' }), actor: approver }).code, REFUSAL.WRONG_STATUS);
});

test('only assigned approvers may decide when approvers are assigned', () => {
  const sub = report({ status: 'submitted', approverIds: [3] });
  assert.equal(checkTransition({ action: 'approve', report: sub, actor: approver }).code, REFUSAL.NOT_ASSIGNED);
  assert.equal(checkTransition({ action: 'approve', report: sub, actor: otherApprover }).ok, true);
});

test('pay is not limited to assigned approvers', () => {
  const r = checkTransition({ action: 'pay', report: report({ status: 'approved', approverIds: [3] }), actor: approver });
  assert.equal(r.ok, true);
});

test('archived reports cannot change status', () => {
  const r = checkTransition({ action: 'submit', report: report({ archived: true }), actor: employee });
  assert.equal(r.code, REFUSAL.ARCHIVED);
});

test('edits only by owner, only in draft', () => {
  assert.equal(checkEditable(report(), employee).ok, true);
  assert.equal(checkEditable(report(), approver).code, REFUSAL.NOT_OWNER);
  assert.equal(checkEditable(report({ status: 'submitted' }), employee).code, REFUSAL.WRONG_STATUS);
});

test('archive only draft or paid; restore only archived', () => {
  assert.equal(checkArchive(report(), employee, true).ok, true);
  assert.equal(checkArchive(report({ status: 'paid' }), employee, true).ok, true);
  assert.equal(checkArchive(report({ status: 'approved' }), employee, true).code, REFUSAL.WRONG_STATUS);
  assert.equal(checkArchive(report(), employee, false).code, REFUSAL.WRONG_STATUS);
  assert.equal(checkArchive(report({ archived: true }), employee, false).ok, true);
});
