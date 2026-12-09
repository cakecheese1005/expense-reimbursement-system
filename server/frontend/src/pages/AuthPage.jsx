import { useState } from 'react';
import { ArrowRight, ShieldCheck, Eye, EyeOff, LockKeyhole, Mail, Wallet } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ErrorMessage } from '../components/Feedback';

export default function AuthPage({ mode = 'login' }) {
  const isRegister = mode === 'register';
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      if (isRegister) await register(form.name, form.email, form.password);
      else await login(form.email, form.password);
      navigate('/', { replace: true });
    } catch (err) { setError(err.message || 'Unable to sign in'); }
    finally { setBusy(false); }
  }

  return (
    <div className="auth-layout">
      <section className="auth-visual">
        <div className="auth-visual-inner">
          <div className="auth-brand"><div className="brand-mark"><Wallet size={22}/></div><strong>reimburse<span>.</span></strong></div>
          <div className="auth-hero-copy"><div className="eyebrow light"><span/> EXPENSE MANAGEMENT, REIMAGINED</div><h1>Clarity from<br/><em>spend to settled.</em></h1><p>One calm place to submit expenses, review requests and keep every reimbursement moving.</p></div>
          <div className="auth-preview-card"><div className="preview-card-head"><div><small>THIS MONTH</small><strong>Reimbursements</strong></div><span className="preview-pill"><ShieldCheck size={13}/> On track</span></div><div className="preview-value">₹ 48,250<span> · due to employees</span></div><div className="preview-bars"><i/><i/><i/><i/><i/><i/><i/></div><div className="preview-card-foot"><span>Approval activity</span><strong>+12.8%</strong></div></div>
          <div className="auth-visual-foot"><span>BUILT FOR BETTER BUSINESS OPERATIONS</span><span>01 — 03</span></div>
        </div>
      </section>
      <section className="auth-form-side">
        <div className="auth-mobile-brand"><div className="brand-mark"><Wallet size={20}/></div><strong>reimburse<span>.</span></strong></div>
        <div className="auth-form-wrap">
          <div className="auth-form-kicker">{isRegister ? 'GET STARTED' : 'WELCOME BACK'}</div>
          <h2>{isRegister ? 'Create your account' : 'Sign in to your workspace'}</h2>
          <p className="auth-subtitle">{isRegister ? 'Create an employee account to start managing expenses.' : 'Enter your details to continue to your expense workspace.'}</p>
          <form className="auth-form" onSubmit={submit}>
            {isRegister && <label className="field"><span>Full name</span><div className="input-wrap"><input required maxLength="100" placeholder="e.g. Ananya Singh" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></div></label>}
            <label className="field"><span>Email address</span><div className="input-wrap"><Mail size={17}/><input required type="email" placeholder="you@company.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}/></div></label>
            <label className="field"><span>Password</span><div className="input-wrap"><LockKeyhole size={17}/><input required minLength={isRegister ? 8 : 1} type={showPassword ? 'text' : 'password'} placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })}/><button type="button" className="input-action" onClick={() => setShowPassword(!showPassword)} aria-label="Toggle password visibility">{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
            <ErrorMessage error={error}/>
            <button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'} <ArrowRight size={17}/></button>
          </form>
          <div className="auth-switch">{isRegister ? 'Already have an account?' : 'New to the workspace?'} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link></div>
          <div className="auth-security"><LockKeyhole size={14}/> Your account is protected with secure authentication.</div>
        </div>
        <div className="auth-bottom-line">© 2026 Reimburse · BUSY Infotech</div>
      </section>
    </div>
  );
}
