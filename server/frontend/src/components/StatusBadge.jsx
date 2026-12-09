const LABELS = { draft: 'Draft', submitted: 'Awaiting review', approved: 'Approved', paid: 'Paid', rejected: 'Rejected' };
export default function StatusBadge({ status }) {
  return <span className={`status-badge status-${String(status || 'draft').toLowerCase()}`}>{LABELS[status] || status || 'Unknown'}</span>;
}
