/**
 * Run independent report actions and preserve one outcome per input ID.
 * `execute` must perform one report in its own transaction. A rejected promise
 * becomes a generic per-report failure; internal details stay server-side.
 */
export async function collectBulkOutcomes(reportIds, execute, onUnexpectedError = () => {}) {
  const settled = await Promise.allSettled(reportIds.map((reportId) => execute(reportId)));
  return settled.map((item, index) => {
    if (item.status === 'fulfilled') return item.value;
    onUnexpectedError(item.reason, reportIds[index]);
    return {
      reportId: reportIds[index],
      success: false,
      code: 'PROCESSING_ERROR',
      message: 'This report could not be processed. No changes were committed for this report; please retry.',
    };
  });
}
