import { withTransaction } from '../db/pool.js';
import { HttpError } from '../lib/httpError.js';
import { collectBulkOutcomes } from '../domain/bulk-results.js';
import { applyTransition } from './reports.js';

function expectedFailure(error) {
  if (error instanceof HttpError) {
    return {
      success: false,
      code: error.details?.code ?? (error.status === 404 ? 'NOT_FOUND' : 'NOT_ALLOWED'),
      message: error.message,
    };
  }
  return null;
}

/**
 * Each report is processed in its own transaction. One invalid report must
 * not roll back valid actions in the same bulk request (assignment goal 7).
 */
export async function bulkTransition(user, reportIds, action, reason) {
  const results = await collectBulkOutcomes(
    reportIds,
    async (reportId) => {
      try {
        const result = await withTransaction((client) =>
          applyTransition(client, user, reportId, action, reason));

        if (!result.ok) {
          return {
            reportId,
            success: false,
            code: result.code,
            message: result.message,
          };
        }

        return {
          reportId,
          success: true,
          fromStatus: result.from,
          status: result.to,
        };
      } catch (error) {
        const failure = expectedFailure(error);
        if (failure) return { reportId, ...failure };
        throw error;
      }
    },
    (error, reportId) => console.error(`Bulk ${action} failed for report ${reportId}:`, error),
  );

  const succeeded = results.filter((item) => item.success).length;
  return {
    action,
    total: results.length,
    succeeded,
    failed: results.length - succeeded,
    results,
  };
}
