import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Bell, CheckCheck, Clock3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { ErrorMessage, Loading, EmptyState } from '../components/Feedback';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
function waitingLabel(value) {
  if (!value) return 'Overdue';
  const match = String(value).match(/(\d+)\s+days?/i);
  return match ? `${match[1]} days waiting` : 'Waiting too long';
}

export default function AlertsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  async function load() {
    setLoading(true); setError('');
    try { setData(await api.get('/reports/alerts')); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  async function dismiss(id) {
    setBusyId(id); setError('');
    try { await api.post(`/reports/${id}/alerts/dismiss`); await load(); window.dispatchEvent(new Event('busy-alerts-updated')); }
    catch (err) { setError(err.message); }
    finally { setBusyId(null); }
  }
  return <div className="page-stack"><div className="page-heading"><div><div className="eyebrow">FOLLOW-UP REQUIRED</div><h1>Stale approval alerts</h1><p>Reports that have been waiting longer than the configured review window.</p></div><div className="alert-count"><Bell size={17}/><strong>{data?.count ?? '—'}</strong><span>active alerts</span></div></div><ErrorMessage error={error}/>
    <div className="notice-banner"><AlertTriangle size={18}/><div><strong>Keep approvals moving</strong><p>Alerts appear after {data?.staleAfterDays ?? 3} days without a decision. Dismissed alerts return after another {data?.realertAfterDays ?? 2} days if the report is still pending.</p></div></div>
    <section className="panel alert-list-panel"><div className="panel-heading"><div><h2>Needs your attention</h2><p>Reports assigned to you, plus reports with no assigned approver.</p></div></div>{loading ? <Loading label="Checking stale reports…"/> : data?.items?.length ? <div className="alert-list">{data.items.map(item => <article className="alert-card" key={item.id}><div className="alert-card-icon"><Clock3 size={19}/></div><div className="alert-card-main"><div className="alert-card-title"><h3>{item.title}</h3><span className="stale-tag">{waitingLabel(item.waiting_for)}</span></div><p>Submitted by <strong>{item.owner_name}</strong> · {money(item.total_amount)}</p><small>Submitted {new Date(item.submitted_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</small></div><div className="alert-card-actions"><Link className="button button-primary button-compact" to={`/reports/${item.id}`}>Review <ArrowRight size={14}/></Link>{item.assigned_to_me ? <button className="button button-ghost button-compact" disabled={busyId === item.id} onClick={() => dismiss(item.id)}><CheckCheck size={15}/> Dismiss</button> : <span className="muted-copy">Unassigned</span>}</div></article>)}</div> : <EmptyState title="You're all caught up" description="No reports have crossed the stale approval threshold."/>}</section>
  </div>;
}