import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectBulkOutcomes } from '../src/domain/bulk-results.js';

test('bulk results preserve successful and refused report outcomes independently', async () => {
  const reportIds = [101, 102, 103];
  const results = await collectBulkOutcomes(reportIds, async (id) => {
    if (id === 101) return { reportId: id, success: true, status: 'approved' };
    if (id === 102) return { reportId: id, success: false, code: 'OWN_REPORT', message: 'Cannot approve your own report.' };
    throw new Error('simulated database failure');
  }, () => {});

  assert.equal(results.length, 3);
  assert.equal(results[0].success, true);
  assert.equal(results[1].code, 'OWN_REPORT');
  assert.equal(results[2].code, 'PROCESSING_ERROR');
});

test('one failed bulk item does not reject the entire bulk operation', async () => {
  const results = await collectBulkOutcomes([1, 2], async (id) => {
    if (id === 1) throw new Error('failure');
    return { reportId: id, success: true };
  }, () => {});

  assert.equal(results[0].success, false);
  assert.equal(results[1].success, true);
});
