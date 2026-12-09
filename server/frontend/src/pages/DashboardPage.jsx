import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, Clock3, FileCheck2, Plus, ReceiptText, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, queryString } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { EmptyState, ErrorMessage, Loading } from '../components/Feedback';
import StatusBadge from '../components/StatusBadge';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
const date = value => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

function MiniChart({ rows = [] }) {
  const values = rows.map(row => Number(row.amount || 0));
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => `${24 + i * 48},${104 - (v / max) * 76}`).join(' ');
  return <div className="chart-wrap"><svg viewBox="0 0 360 128" role="img" aria-label="Weekly reimbursements paid chart"><defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#43a68c" stopOpacity=".25"/><stop offset="100%" stopColor="#43a68c" stopOpacity="0"/></linearGradient></defs><path d={`M ${points} L ${24 + Math.max(values.length - 1, 0) * 48},112 L 24,112 Z`} fill="url(#chartFill)"/><polyline points={points} fill="none" stroke="#279779" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{values.map((v, i) => <circle key={i} cx={24 + i * 48} cy={104 - (v / max) * 76} r="3.5" fill="#279779"/> )}<path d="M0 112 H360" stroke="#e8eeeb" strokeWidth="1"/></svg><div className="chart-labels">{rows.map((row, i) => <span key={i}>{row.week_start ? new Date(row.week_start).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) : `W${i + 1}`}</span>)}</div></div>;
}

export default function DashboardPage() {
  const { user, isApprover } = useAuth();
  const [data, setData] = useState(null);
  const [reports, setReports] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/reports/dashboard'),
      api.get(`/reports${queryString({ limit: 5, sortBy: 'submittedAt', sortOrder: 'desc' })}`),
    ]).then(([dashboard, list]) => { setData(dashboard); setReports(list.items || []); })
      .catch(err => setError(err.message)).finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading label="Preparing your overview…"/>;
  const metrics = data?.metrics || {};
  const cards = [
    { label: 'Awaiting approval', value: metrics.awaiting_approval ?? 0, note: 'Reports in review', icon: Clock3, tone: 'sand' },
    { label: 'Reimbursements due', value: money(metrics.reimbursements_due), note: 'Approved · not yet paid', icon: Wallet, tone: 'green' },
    { label: 'Approved this week', value: metrics.approved_this_week ?? 0, note: 'Ready for processing', icon: FileCheck2, tone: 'blue' },
    { label: 'Paid this week', value: metrics.paid_this_week ?? 0, note: 'Successfully settled', icon: CheckCircle2, tone: 'purple' },
  ];

  return <div className="page-stack">
    <div className="page-heading"><div><div className="eyebrow">YOUR WORKSPACE OVERVIEW</div><h1>Good to see you, {user?.name?.split(' ')[0] || 'there'}.</h1><p>Here's what's happening with your expenses today.</p></div><Link className="button button-primary" to="/reports/new"><Plus size={17}/> New expense report</Link></div>
    <ErrorMessage error={error}/>
    <div className="metric-grid">{cards.map((card, i) => { const Icon = card.icon; return <div className="metric-card" key={card.label}><div className="metric-top"><span>{card.label}</span><span className={`metric-icon ${card.tone}`}><Icon size={18}/></span></div><strong className="metric-value">{card.value}</strong><span className="metric-note">{card.note}</span></div>; })}</div>
    <div className="dashboard-grid">
      <section className="panel chart-panel"><div className="panel-heading"><div><h2>Payment activity</h2><p>Reimbursements settled over the last 8 weeks</p></div><span className="panel-period"><CalendarDays size={14}/> 8 weeks</span></div><MiniChart rows={data?.paymentsByWeek || []}/><div className="chart-footer"><span><i className="legend-dot"/> Paid reimbursements</span><strong>{money((data?.paymentsByWeek || []).reduce((sum, row) => sum + Number(row.amount || 0), 0))}</strong></div></section>
      <section className="panel breakdown-panel"><div className="panel-heading"><div><h2>Expense categories</h2><p>Where spending is happening</p></div></div>{(data?.expensesByCategory || []).length ? <div className="category-list">{data.expensesByCategory.slice(0, 6).map((item, i) => { const total = data.expensesByCategory.reduce((s, x) => s + Number(x.total_amount || 0), 0) || 1; return <div className="category-row" key={item.category}><div className="category-name"><span className={`category-dot dot-${i % 5}`}/><span>{item.category}</span><strong>{money(item.total_amount)}</strong></div><div className="category-track"><span style={{ width: `${Math.max(3, Number(item.total_amount || 0) / total * 100)}%` }}/></div></div>; })}</div> : <div className="panel-empty">Expense categories will appear once reports have line items.</div>}</section>
    </div>
    <section className="panel status-breakdown-panel"><div className="panel-heading"><div><h2>Reports by status</h2><p>Current distribution across your visible reports</p></div></div><div className="status-breakdown-list">{(data?.reportsByStatus || []).length ? data.reportsByStatus.map((item, i) => { const total = data.reportsByStatus.reduce((sum, row) => sum + Number(row.report_count || 0), 0) || 1; const width = Number(item.report_count || 0) / total * 100; return <div className="status-breakdown-row" key={item.status}><div><StatusBadge status={item.status}/><strong>{item.report_count}</strong></div><div className="category-track"><span className={`status-fill status-fill-${item.status}`} style={{ width: `${width}%` }}/></div></div>; }) : <div className="panel-empty">Status distribution will appear when reports are created.</div>}</div></section>
    <section className="panel table-panel"><div className="panel-heading"><div><h2>{isApprover ? 'Recently updated reports' : 'Your recent reports'}</h2><p>A quick look at the latest activity</p></div><Link className="text-link" to="/reports">View all reports <ArrowRight size={15}/></Link></div>
      {reports.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Report</th>{isApprover && <th>Employee</th>}<th>Date range</th><th>Amount</th><th>Status</th><th/></tr></thead><tbody>{reports.map(report => <tr key={report.id}><td><Link className="table-primary" to={`/reports/${report.id}`}>{report.title}</Link><small>EXP-{String(report.id).padStart(4, '0')}</small></td>{isApprover && <td>{report.owner_name || '—'}</td>}<td>{date(report.start_date)} – {date(report.end_date)}</td><td className="amount-cell">{money(report.total_amount)}</td><td><StatusBadge status={report.status}/></td><td><Link className="row-arrow" to={`/reports/${report.id}`}><ArrowRight size={16}/></Link></td></tr>)}</tbody></table></div> : <EmptyState title="No reports yet" description="Create your first expense report to get started." action={<Link className="button button-secondary" to="/reports/new">Create a report</Link>}/>}</section>
  </div>;
}
