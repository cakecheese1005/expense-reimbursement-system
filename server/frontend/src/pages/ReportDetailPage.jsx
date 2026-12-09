import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Clock3, Edit3, MessageSquare, MoreHorizontal, Plus, Save, Send, Trash2, Wallet, X, XCircle } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ErrorMessage, Loading } from '../components/Feedback';
import StatusBadge from '../components/StatusBadge';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));
const date = value => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const CATEGORIES = ['travel', 'lodging', 'meals', 'transport', 'supplies', 'software', 'training', 'other'];

export default function ReportDetailPage() {
  const { id } = useParams();
  const { user, isApprover } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [report, setReport] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [newLine, setNewLine] = useState({ expenseDate: localToday(), amount: '', category: 'travel', description: '' });
  const [showLineForm, setShowLineForm] = useState(false);
  const [editingLine, setEditingLine] = useState(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [detailsForm, setDetailsForm] = useState({ title: '', startDate: '', endDate: '' });
  const ownerId = Number(report?.owner_id);
  const isOwner = ownerId === Number(user?.id);
  const editable = isOwner && report?.status === 'draft' && !report?.archived_at;
  const canDecide = isApprover && !isOwner && report?.status === 'submitted';

  const load = useCallback(async () => {
    setError('');
    try {
      const [detail, events] = await Promise.all([api.get(`/reports/${id}`), api.get(`/reports/${id}/timeline`)]);
      setReport(detail); setTimeline(events || []);
      setDetailsForm({ title: detail.title || '', startDate: String(detail.start_date).slice(0, 10), endDate: String(detail.end_date).slice(0, 10) });
      setNewLine(old => ({ ...old, expenseDate: old.expenseDate < String(detail.start_date).slice(0, 10) || old.expenseDate > String(detail.end_date).slice(0, 10) ? String(detail.start_date).slice(0, 10) : old.expenseDate }));
    } catch (err) { setError(err.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function action(path, body = {}) {
    setBusy(true); setError('');
    try { await api.post(`/reports/${id}/${path}`, body); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function addLine(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.post(`/reports/${id}/lines`, newLine); setNewLine({ ...newLine, amount: '', description: '' }); setShowLineForm(false); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function saveLine(e) {
    e.preventDefault(); if (!editingLine) return;
    setBusy(true); setError('');
    try { await api.patch(`/reports/${id}/lines/${editingLine.id}`, { expenseDate: editingLine.expense_date, amount: editingLine.amount, category: editingLine.category, description: editingLine.description || '' }); setEditingLine(null); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function saveDetails(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.patch(`/reports/${id}`, detailsForm); setEditingDetails(false); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function removeLine(lineId) {
    if (!window.confirm('Remove this expense line?')) return;
    setBusy(true); setError('');
    try { await api.delete(`/reports/${id}/lines/${lineId}`); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function addComment(e) {
    e.preventDefault(); if (!comment.trim()) return;
    setBusy(true); setError('');
    try { await api.post(`/reports/${id}/comments`, { body: comment.trim() }); setComment(''); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function reject() {
    const reason = window.prompt('Please provide a reason for rejecting this report:');
    if (reason === null) return;
    if (!reason.trim()) { setError('A rejection reason is required.'); return; }
    await action('reject', { reason: reason.trim() });
  }

  if (!report && !error) return <Loading label="Opening expense report…"/>;
  if (!report) return <div className="page-stack"><Link to="/reports" className="back-link"><ArrowLeft size={16}/> Back to reports</Link><ErrorMessage error={error}/></div>;

  return <div className="page-stack">
    <Link to={isApprover && !isOwner ? '/queue' : '/reports'} className="back-link"><ArrowLeft size={16}/> Back to {isApprover && !isOwner ? 'approval queue' : 'reports'}</Link>
    <div className="detail-heading"><div><div className="eyebrow">EXP-{String(report.id).padStart(4, '0')} · EXPENSE REPORT</div><h1>{report.title}</h1><div className="detail-subline"><StatusBadge status={report.status}/><span>Created {date(report.created_at)}</span><span>·</span><span>{report.owner_name || 'You'}</span></div></div><div className="detail-actions">{editable && <button className="button button-secondary" onClick={() => setEditingDetails(v => !v)}><Edit3 size={16}/> Edit details</button>}{editable && <button className="button button-secondary" onClick={async () => { if (window.confirm('Archive this report?')) { await action('archive'); navigate('/reports'); } }}><MoreHorizontal size={16}/> Archive</button>}{report.archived_at && isOwner && <button className="button button-secondary" onClick={() => action('restore')}>Restore report</button>}{editable && <button className="button button-primary" disabled={busy || !report.lines?.length} onClick={() => action('submit')}>Submit for approval <Send size={16}/></button>}{canDecide && <><button className="button button-danger" disabled={busy} onClick={reject}><XCircle size={16}/> Reject</button><button className="button button-primary" disabled={busy} onClick={() => action('approve')}><Check size={16}/> Approve</button></>}{isApprover && !isOwner && report.status === 'approved' && <button className="button button-primary" disabled={busy} onClick={() => action('pay')}><Wallet size={16}/> Mark as paid</button>}</div></div>
    <ErrorMessage error={error}/>
    {editingDetails && editable && <form className="panel form-panel quick-details-form" onSubmit={saveDetails}><div className="form-grid"><label className="field span-2"><span>Report title</span><input required maxLength="200" value={detailsForm.title} onChange={e => setDetailsForm({ ...detailsForm, title: e.target.value })}/></label><label className="field"><span>Start date</span><input required type="date" value={detailsForm.startDate} onChange={e => setDetailsForm({ ...detailsForm, startDate: e.target.value })}/></label><label className="field"><span>End date</span><input required type="date" min={detailsForm.startDate} value={detailsForm.endDate} onChange={e => setDetailsForm({ ...detailsForm, endDate: e.target.value })}/></label></div><div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setEditingDetails(false)}>Cancel</button><button className="button button-primary" disabled={busy}><Save size={15}/> Save details</button></div></form>}
    {location.state?.notice && <div className="feedback feedback-success"><CheckCircle2 size={17}/>{location.state.notice}</div>}
    <div className="detail-grid">
      <div className="detail-main">
        <section className="panel detail-panel"><div className="panel-heading"><div><h2>Expense breakdown</h2><p>{report.lines?.length || 0} expense line items</p></div>{editable && <button className="button button-secondary button-compact" onClick={() => setShowLineForm(!showLineForm)}><Plus size={15}/> Add expense</button>}</div>
          {showLineForm && <form className="quick-line-form" onSubmit={addLine}><label className="field"><span>Date</span><input type="date" required value={newLine.expenseDate} onChange={e => setNewLine({ ...newLine, expenseDate: e.target.value })}/></label><label className="field"><span>Amount</span><input type="number" min="0.01" step="0.01" required value={newLine.amount} onChange={e => setNewLine({ ...newLine, amount: e.target.value })}/></label><label className="field"><span>Category</span><select value={newLine.category} onChange={e => setNewLine({ ...newLine, category: e.target.value })}>{CATEGORIES.map(cat => <option key={cat}>{cat}</option>)}</select></label><label className="field"><span>Description</span><input value={newLine.description} onChange={e => setNewLine({ ...newLine, description: e.target.value })}/></label><button className="button button-primary button-compact" disabled={busy}>Save line</button></form>}
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Expense</th><th>Date</th><th>Category</th><th>Amount</th>{editable && <th/>}</tr></thead><tbody>{(report.lines || []).map(line => editingLine?.id === line.id ? <tr key={line.id}><td colSpan={editable ? 5 : 4}><form className="inline-edit-line" onSubmit={saveLine}><input aria-label="Description" value={editingLine.description || ''} placeholder="Description" onChange={e => setEditingLine({ ...editingLine, description: e.target.value })}/><input aria-label="Date" type="date" value={String(editingLine.expense_date).slice(0,10)} onChange={e => setEditingLine({ ...editingLine, expense_date: e.target.value })}/><select aria-label="Category" value={editingLine.category} onChange={e => setEditingLine({ ...editingLine, category: e.target.value })}>{CATEGORIES.map(cat => <option key={cat}>{cat}</option>)}</select><input aria-label="Amount" type="number" min="0.01" step="0.01" value={editingLine.amount} onChange={e => setEditingLine({ ...editingLine, amount: e.target.value })}/><button className="icon-button" type="submit" disabled={busy}><Save size={15}/></button><button className="icon-button" type="button" onClick={() => setEditingLine(null)}><X size={15}/></button></form></td></tr> : <tr key={line.id}><td className="table-primary">{line.description || 'Business expense'}</td><td>{date(line.expense_date)}</td><td><span className="category-label">{line.category}</span></td><td className="amount-cell">{money(line.amount)}</td>{editable && <td><div className="row-action-group"><button className="icon-button" title="Edit expense" onClick={() => setEditingLine({ ...line })}><Edit3 size={14}/></button><button className="icon-button danger-icon" title="Remove expense" onClick={() => removeLine(line.id)}><Trash2 size={15}/></button></div></td>}</tr>)}</tbody></table></div>
          <div className="report-total"><span>Total claimed</span><strong>{money(report.total_amount)}</strong></div>
        </section>
        <section className="panel detail-panel"><div className="panel-heading"><div><h2>Activity & comments</h2><p>A permanent record of decisions and updates</p></div><span className="panel-period"><Clock3 size={14}/> Timeline</span></div><div className="timeline">{timeline.map(event => <div className="timeline-item" key={event.id}><div className={`timeline-marker ${event.event_type === 'comment' ? 'comment-marker' : ''}`}>{event.event_type === 'comment' ? <MessageSquare size={14}/> : <CheckCircle2 size={14}/>}</div><div className="timeline-body"><div className="timeline-top"><strong>{event.actor_name}</strong><span>{date(event.created_at)}</span></div>{event.event_type === 'comment' ? <p>{event.body}</p> : <><p>{event.action?.replaceAll('_', ' ') || 'updated'} · {event.from_status || '—'} → {event.to_status || '—'}</p>{event.action === 'reject' && event.body && <div className="rejection-note">Reason: {event.body}</div>}</>}</div></div>)}{!timeline.length && <div className="panel-empty">Activity will appear here as the report moves through review.</div>}</div><form className="comment-form" onSubmit={addComment}><input placeholder="Add a comment to this report…" value={comment} onChange={e => setComment(e.target.value)} maxLength="2000"/><button className="button button-primary button-compact" disabled={busy || !comment.trim()}><Send size={15}/> Comment</button></form></section>
      </div>
      <aside className="detail-aside">
        <section className="panel side-detail-card"><h3>Report information</h3><div className="info-pair"><span>Owner</span><strong>{report.owner_name || 'You'}</strong></div><div className="info-pair"><span>Date range</span><strong>{date(report.start_date)} – {date(report.end_date)}</strong></div><div className="info-pair"><span>Submitted</span><strong>{date(report.submitted_at)}</strong></div><div className="info-pair"><span>Approved</span><strong>{date(report.approved_at)}</strong></div><div className="info-pair"><span>Paid</span><strong>{date(report.paid_at)}</strong></div></section>
        <section className="panel side-detail-card"><h3>Assigned approvers</h3>{report.approvers?.length ? report.approvers.map(person => <div className="person-row" key={person.id}><div className="person-avatar">{person.name?.slice(0, 1)}</div><div><strong>{person.name}</strong><small>{person.email}</small></div></div>) : <p className="muted-copy">No approvers assigned. Any eligible approver may decide this report.</p>}</section>
        {report.status === 'submitted' && <section className="approval-note"><ShieldCheckIcon/><strong>Under review</strong><p>This report is waiting for an authorised approver to make a decision.</p></section>}
      </aside>
    </div>
  </div>;
}
function ShieldCheckIcon() { return <CheckCircle2 size={20}/>; }
