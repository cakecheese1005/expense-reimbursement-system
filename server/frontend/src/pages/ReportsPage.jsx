import { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, ArrowRight, ChevronLeft, ChevronRight, FilePlus2, Filter, Search, SlidersHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, queryString } from '../lib/api';
import { ErrorMessage, Loading, EmptyState } from '../components/Feedback';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
const date = value => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export default function ReportsPage() {
  const { isApprover } = useAuth();
  const [filters, setFilters] = useState({ search: '', status: '', ownerId: '', approverId: '', sortBy: 'submittedAt', sortOrder: 'desc', includeArchived: false });
  const [draftSearch, setDraftSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await api.get(`/reports${queryString({ ...filters, page, limit: 10 })}`)); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);

  function applySearch(e) { e.preventDefault(); setPage(1); setFilters(old => ({ ...old, search: draftSearch.trim() })); }
  function changeFilter(key, value) { setPage(1); setFilters(old => ({ ...old, [key]: value })); }

  return <div className="page-stack">
    <div className="page-heading"><div><div className="eyebrow">EXPENSE MANAGEMENT</div><h1>Expense reports</h1><p>Track submissions, review progress and keep every claim organised.</p></div><Link className="button button-primary" to="/reports/new"><FilePlus2 size={17}/> Create report</Link></div>
    <section className="panel filter-panel"><form className="filter-row" onSubmit={applySearch}><div className="search-box"><Search size={17}/><input placeholder="Search report title…" value={draftSearch} onChange={e => setDraftSearch(e.target.value)}/></div><select value={filters.status} onChange={e => changeFilter('status', e.target.value)}><option value="">All statuses</option><option value="draft">Draft</option><option value="submitted">Submitted</option><option value="approved">Approved</option><option value="paid">Paid</option></select><select value={filters.sortBy} onChange={e => changeFilter('sortBy', e.target.value)}><option value="submittedAt">Submitted date</option><option value="totalAmount">Total amount</option><option value="status">Status</option></select>{isApprover && <><input className="filter-id-input" type="number" min="1" placeholder="Owner ID" aria-label="Filter by owner ID" value={filters.ownerId} onChange={e => changeFilter('ownerId', e.target.value)}/><input className="filter-id-input" type="number" min="1" placeholder="Approver ID" aria-label="Filter by approver ID" value={filters.approverId} onChange={e => changeFilter('approverId', e.target.value)}/></>}<button type="button" className="button button-secondary button-compact" onClick={() => changeFilter('sortOrder', filters.sortOrder === 'asc' ? 'desc' : 'asc')}><ArrowDownUp size={15}/>{filters.sortOrder === 'asc' ? 'Oldest first' : 'Newest first'}</button><button className="button button-primary button-compact" type="submit">Search</button></form><label className="archive-toggle"><input type="checkbox" checked={filters.includeArchived} onChange={e => changeFilter('includeArchived', e.target.checked)}/> Include archived reports</label></section>
    <ErrorMessage error={error}/>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>All reports</h2><p>{data?.pagination?.total ?? 0} matching records</p></div><div className="result-label"><SlidersHorizontal size={14}/> Server-filtered results</div></div>
      {loading ? <Loading label="Loading reports…"/> : data?.items?.length ? <><div className="table-scroll"><table className="data-table"><thead><tr><th>Report</th>{isApprover && <th>Employee</th>}<th>Period</th><th>Submitted</th><th>Amount</th><th>Status</th><th/></tr></thead><tbody>{data.items.map(report => <tr key={report.id}><td><Link className="table-primary" to={`/reports/${report.id}`}>{report.title}</Link><small>EXP-{String(report.id).padStart(4, '0')}</small></td>{isApprover && <td>{report.owner_name || '—'}{report.assigned_to_me && <small className="inline-tag">Assigned to you</small>}</td>}<td>{date(report.start_date)} – {date(report.end_date)}</td><td>{date(report.submitted_at)}</td><td className="amount-cell">{money(report.total_amount)}</td><td><StatusBadge status={report.status}/></td><td><Link className="row-arrow" to={`/reports/${report.id}`}><ArrowRight size={16}/></Link></td></tr>)}</tbody></table></div><div className="pagination"><span>Showing {(page - 1) * (data.pagination?.limit || 10) + 1}–{Math.min(page * (data.pagination?.limit || 10), data.pagination?.total || 0)} of {data.pagination?.total || 0}</span><div><button className="icon-button" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}><ChevronLeft size={17}/></button><span className="page-number">{page} / {Math.max(data.pagination?.totalPages || 1, 1)}</span><button className="icon-button" disabled={page >= (data.pagination?.totalPages || 1)} onClick={() => setPage(p => p + 1)}><ChevronRight size={17}/></button></div></div></> : <EmptyState title="Nothing matches these filters" description="Try another search or create a new expense report." action={<button className="button button-secondary" onClick={() => { setDraftSearch(''); setFilters({ search: '', status: '', ownerId: '', approverId: '', sortBy: 'submittedAt', sortOrder: 'desc', includeArchived: false }); }}>Clear filters</button>}/>}</section>
  </div>;
}
