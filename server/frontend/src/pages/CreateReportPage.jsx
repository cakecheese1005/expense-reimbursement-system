import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Trash2, Users, CalendarDays, ReceiptText } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorMessage } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';

const CATEGORIES = ['travel', 'lodging', 'meals', 'transport', 'supplies', 'software', 'training', 'other'];
const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const initialLine = () => ({ expenseDate: today, amount: '', category: 'travel', description: '' });
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));

export default function CreateReportPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [form, setForm] = useState({ title: '', startDate: today, endDate: today, approverIds: [] });
  const [lines, setLines] = useState([initialLine()]);
  const [approvers, setApprovers] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const total = useMemo(() => lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0), [lines]);

  useEffect(() => { api.get('/reports/approvers').then(setApprovers).catch(err => setError(err.message)); }, []);
  function updateLine(index, key, value) { setLines(old => old.map((line, i) => i === index ? { ...line, [key]: value } : line)); }
  function toggleApprover(id) { setForm(old => ({ ...old, approverIds: old.approverIds.includes(Number(id)) ? old.approverIds.filter(x => x !== Number(id)) : [...old.approverIds, Number(id)] })); }

  async function submit(e) {
    e.preventDefault(); setError('');
    if (form.endDate < form.startDate) { setError('The end date must be on or after the start date.'); return; }
    const validLines = lines.filter(line => line.expenseDate && Number(line.amount) > 0);
    if (!validLines.length) { setError('Add at least one expense with a positive amount.'); return; }
    if (validLines.some(line => line.expenseDate < form.startDate || line.expenseDate > form.endDate)) { setError('Every expense date must fall within the report date range.'); return; }
    setBusy(true);
    let createdReport = null;
    try {
      createdReport = await api.post('/reports', form);
      for (const line of validLines) await api.post(`/reports/${createdReport.id}/lines`, line);
      navigate(`/reports/${createdReport.id}`, { replace: true, state: { notice: 'Your draft report has been created.' } });
    } catch (err) {
      if (createdReport?.id) navigate(`/reports/${createdReport.id}`, { replace: true, state: { notice: `The draft was created, but an expense line could not be saved: ${err.message}. Add or correct the remaining lines here.` } });
      else setError(err.message || 'Could not create the report.');
    }
    finally { setBusy(false); }
  }

  return <div className="page-stack narrow-page"><Link to="/reports" className="back-link"><ArrowLeft size={16}/> Back to reports</Link><div className="page-heading"><div><div className="eyebrow">NEW SUBMISSION</div><h1>Create expense report</h1><p>Group related business expenses into one report for review.</p></div></div>
    <form onSubmit={submit} className="form-stack">
      <section className="panel form-panel"><div className="form-section-title"><div className="section-icon"><ReceiptText size={18}/></div><div><h2>Report details</h2><p>Give your claim a clear name and date range.</p></div></div><div className="form-grid"><label className="field span-2"><span>Report title</span><input required maxLength="200" placeholder="e.g. Delhi client visit" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}/></label><label className="field"><span>Start date</span><input required type="date" value={form.startDate} onChange={e => { const value = e.target.value; setForm({ ...form, startDate: value }); setLines(old => old.map(line => line.expenseDate < value || line.expenseDate > form.endDate ? { ...line, expenseDate: value } : line)); }}/></label><label className="field"><span>End date</span><input required type="date" min={form.startDate} value={form.endDate} onChange={e => { const value = e.target.value; setForm({ ...form, endDate: value }); setLines(old => old.map(line => line.expenseDate > value || line.expenseDate < form.startDate ? { ...line, expenseDate: value } : line)); }}/></label></div></section>
      <section className="panel form-panel"><div className="form-section-title"><div className="section-icon"><Users size={18}/></div><div><h2>Assign approvers</h2><p>Select one or more people who can review this report.</p></div></div>{approvers.filter(person => Number(person.id) !== Number(user?.id)).length ? <div className="approver-choice-grid">{approvers.filter(person => Number(person.id) !== Number(user?.id)).map(person => <label className={`approver-choice ${form.approverIds.includes(Number(person.id)) ? 'selected' : ''}`} key={person.id}><input type="checkbox" checked={form.approverIds.includes(Number(person.id))} onChange={() => toggleApprover(person.id)}/><span className="choice-avatar">{person.name?.slice(0, 1)?.toUpperCase()}</span><span className="choice-copy"><strong>{person.name}</strong><small>{person.email}</small></span></label>)}</div> : <div className="helper-box">No approvers are available yet. You can save a draft and assign an approver later.</div>}</section>
      <section className="panel form-panel"><div className="form-section-title between"><div className="title-left"><div className="section-icon"><CalendarDays size={18}/></div><div><h2>Expense line items</h2><p>Add each expense separately. Your total is calculated automatically.</p></div></div><button type="button" className="button button-secondary button-compact" onClick={() => setLines(old => [...old, initialLine()])}><Plus size={15}/> Add line</button></div>
        <div className="line-list">{lines.map((line, index) => <div className="expense-editor" key={index}><div className="expense-editor-head"><strong>Expense {String(index + 1).padStart(2, '0')}</strong>{lines.length > 1 && <button type="button" className="icon-button danger-icon" onClick={() => setLines(old => old.filter((_, i) => i !== index))}><Trash2 size={16}/></button>}</div><div className="form-grid line-grid"><label className="field"><span>Date</span><input type="date" required value={line.expenseDate} onChange={e => updateLine(index, 'expenseDate', e.target.value)}/></label><label className="field"><span>Amount (₹)</span><input type="number" min="0.01" step="0.01" required placeholder="0.00" value={line.amount} onChange={e => updateLine(index, 'amount', e.target.value)}/></label><label className="field"><span>Category</span><select value={line.category} onChange={e => updateLine(index, 'category', e.target.value)}>{CATEGORIES.map(cat => <option key={cat} value={cat}>{cat[0].toUpperCase() + cat.slice(1)}</option>)}</select></label><label className="field span-2"><span>Description</span><input maxLength="500" placeholder="Add a short business purpose or description" value={line.description} onChange={e => updateLine(index, 'description', e.target.value)}/></label></div></div>)}</div>
        <div className="total-strip"><span>Estimated report total</span><strong>{money(total)}</strong></div>
      </section>
      <ErrorMessage error={error}/><div className="form-actions"><Link className="button button-secondary" to="/reports">Cancel</Link><button className="button button-primary" disabled={busy}>{busy ? 'Saving report…' : 'Create draft report'} <ArrowLeft className="button-arrow" size={16}/></button></div>
    </form>
  </div>;
}
