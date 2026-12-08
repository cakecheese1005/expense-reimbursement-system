import { query } from '../db/pool.js';
import { buildReportListQuery } from '../domain/report-list-query.js';

export async function listReports(user, filters) {
  const built = buildReportListQuery(user, filters);
  const [countResult, itemsResult] = await Promise.all([
    query(built.countSql, built.countValues),
    query(built.itemsSql, built.values),
  ]);
  const total = Number(countResult.rows[0]?.total ?? 0);
  return {
    items: itemsResult.rows,
    pagination: {
      page: built.page,
      limit: built.limit,
      total,
      totalPages: Math.ceil(total / built.limit),
    },
    filters: {
      search: filters.search ?? null,
      status: filters.status ?? null,
      ownerId: filters.ownerId ?? null,
      approverId: filters.approverId ?? null,
      assignedToMe: Boolean(filters.assignedToMe),
      includeArchived: Boolean(filters.includeArchived),
      sortBy: filters.sortBy ?? 'submittedAt',
      sortOrder: filters.sortOrder ?? 'desc',
    },
  };
}
