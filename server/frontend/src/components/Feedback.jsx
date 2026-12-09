import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react';

export function Loading({ label = 'Loading workspace…' }) {
  return <div className="loading-state"><LoaderCircle className="spin" size={22} /><span>{label}</span></div>;
}

export function ErrorMessage({ error }) {
  if (!error) return null;
  return <div className="feedback feedback-error"><AlertCircle size={17} /><span>{error.message || String(error)}</span></div>;
}

export function SuccessMessage({ children }) {
  if (!children) return null;
  return <div className="feedback feedback-success"><CheckCircle2 size={17} /><span>{children}</span></div>;
}

export function EmptyState({ title, description, action }) {
  return <div className="empty-state"><div className="empty-icon">⌁</div><h3>{title}</h3><p>{description}</p>{action}</div>;
}
