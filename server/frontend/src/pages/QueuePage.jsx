import { useCallback, useEffect, useState } from 'react';
import { Download, ArrowRight, Check, CheckSquare, Search, Square, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, queryString, saveBlob } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ErrorMessage, Loading, EmptyState } from '../components/Feedback';
import StatusBadge from '../components/StatusBadge';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
const date = value => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export default function QueuePage() {
  const { user } = useAuth();
  const [scope, setScope] = useState('all');
  const [search, setSearch] = useState('');
  const [draftSearch, setDraftSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await api.get(`/reports/${scope === 'assigned' ? 'queue/assigned' : 'queue'}${queryString({ search, page, limit: 10 })}`);
      setRows(result.items || []); setPagination(result.pagination); setSelected([]);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, [scope, search, page]);
  useEffect(() => { load(); }, [load]);

  function toggle(id) { setSelected(old => old.includes(Number(id)) ? old.filter(x => x !== Number(id)) : [...old, Number(id)]); }
  function toggleAll() { setSelected(selected.length === rows.length ? [] : rows.map(row => Number(row.id))); }

  async function bulk(action) {
    if (!selected.length) return;
    let body = { reportIds: selected };
    if (action === 'reject') {
      const reason = window.prompt('Enter a rejection reason for the selected reports:');
      if (reason === null) return;
      if (!reason.trim()) { setError('A rejection reason is required.'); return; }
      body.reason = reason.trim();
    }
    setBusy(true); setError(''); setSummary('');
    try {
      const result = await api.post(`/reports/bulk/${action}`, body);
      const failures = (result.results || []).filter(item => !item.success);
      const ownRefusals = failures.filter(item => item.code === 'OWN_REPORT');
      const otherRefusals = failures.filter(item => item.code !== 'OWN_REPORT');
      const parts = [`${result.succeeded} succeeded`];
      if (ownRefusals.length) parts.push(`${ownRefusals.length} refused because you own them (${ownRefusals.map(item => `#${item.reportId}`).join(', ')})`);
      if (otherRefusals.length) parts.push(`${otherRefusals.length} refused for other reasons — ${otherRefusals.map(item => `#${item.reportId}: ${item.message}`).join('; ')}`);
      setSummary(parts.join(' · '));
      await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <div className="page-stack"><div className="page-heading"><div><div className="eyebrow">MANAGER WORKSPACE</div><h1>Approval queue</h1><p>Review submitted claims and keep decisions moving.</p></div><div className="heading-actions"><button className="button button-secondary" onClick={async () => { try { const blob = await api.download('/reports/export/reimbursements.csv'); saveBlob(blob, 'reimbursements-due.csv'); } catch (err) { setError(err.message); } }}><Download size={16}/> Export reimbursements</button><div className="queue-total"><strong>{pagination?.total ?? '—'}</strong><span>awaiting review</span></div></div></div>
    <div className="queue-tabs"><button className={scope === 'all' ? 'active' : ''} onClick={() => { setScope('all'); setPage(1); }}>All submitted</button><button className={scope === 'assigned' ? 'active' : ''} onClick={() => { setScope('assigned'); setPage(1); }}>Assigned to me</button></div>
    <section className="panel filter-panel"><form className="filter-row" onSubmit={e => { e.preventDefault(); setPage(1); setSearch(draftSearch.trim()); }}><div className="search-box"><Search size={17}/><input placeholder="Search report title…" value={draftSearch} onChange={e => setDraftSearch(e.target.value)}/></div><button className="button button-primary button-compact">Search queue</button></form></section>
    <ErrorMessage error={error}/>{summary && <div className="feedback feedback-success">{summary}</div>}
    <section className="panel table-panel"><div className="panel-heading"><div><h2>Reports awaiting decision</h2><p>Review the details before taking action.</p></div>{selected.length > 0 && <div className="bulk-actions"><span>{selected.length} selected</span><button disabled={busy} className="button button-secondary button-compact" onClick={() => bulk('reject')}><XCircle size={15}/> Reject</button><button disabled={busy} className="button button-primary button-compact" onClick={() => bulk('approve')}><Check size={15}/> Approve</button></div>}</div>
      {loading ? <Loading label="Loading approval queue…"/> : rows.length ? <><div className="table-scroll"><table className="data-table"><thead><tr><th><button className="check-button" onClick={toggleAll}>{selected.length === rows.length && rows.length ? <CheckSquare size={17}/> : <Square size={17}/>}</button></th><th>Report</th><th>Employee</th><th>Submitted</th><th>Amount</th><th>Approvers</th><th/></tr></thead><tbody>{rows.map(report => <tr key={report.id} className={selected.includes(Number(report.id)) ? 'selected-row' : ''}><td><button className="check-button" onClick={() => toggle(report.id)}>{selected.includes(Number(report.id)) ? <CheckSquare size={17}/> : <Square size={17}/>}</button></td><td><Link className="table-primary" to={`/reports/${report.id}`}>{report.title}</Link><small>EXP-{String(report.id).padStart(4, '0')}</small></td><td>{report.owner_name}</td><td>{date(report.submitted_at)}</td><td className="amount-cell">{money(report.total_amount)}</td><td>{Number(report.owner_id) === Number(user?.id) ? <span className="inline-tag">Your report — another approver decides</span> : report.assigned_to_me ? <span className="inline-tag">Assigned to you</span> : <span className="muted-copy">Shared queue</span>}</td><td><Link className="row-arrow" to={`/reports/${report.id}`}><ArrowRight size={16}/></Link></td></tr>)}</tbody></table></div><div className="pagination"><span>{pagination?.total || 0} reports</span><div><button className="icon-button" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button><span className="page-number">{page} / {Math.max(pagination?.totalPages || 1, 1)}</span><button className="icon-button" disabled={page >= (pagination?.totalPages || 1)} onClick={() => setPage(p => p + 1)}>›</button></div></div></> : <EmptyState title="Queue is clear" description="There are no submitted reports waiting for a decision."/>}</section>
  </div>;
}