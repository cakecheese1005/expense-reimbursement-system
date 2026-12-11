import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';

import {
  Activity,
  Bell,
  LayoutDashboard,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  LogOut,
  Menu,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';

import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export default function Layout() {
  const { user, isApprover, logout } = useAuth();

  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [alertCount, setAlertCount] = useState(0);

  useEffect(() => {
    if (!isApprover) {
      setAlertCount(0);
      return undefined;
    }

    let active = true;

    const refresh = () => {
      api
        .get('/reports/alerts')
        .then((data) => {
          if (active) {
            setAlertCount(Number(data.count || 0));
          }
        })
        .catch(() => {});
    };

    refresh();

    window.addEventListener('busy-alerts-updated', refresh);

    return () => {
      active = false;
      window.removeEventListener('busy-alerts-updated', refresh);
    };
  }, [isApprover, location.pathname]);

  const title = location.pathname.startsWith('/queue')
    ? 'Approval queue'
    : location.pathname.startsWith('/alerts')
      ? 'Approval alerts'
      : location.pathname.startsWith('/reports/new')
        ? 'New expense report'
        : location.pathname.startsWith('/reports/')
          ? 'Report details'
          : location.pathname.startsWith('/reports')
            ? 'Expense reports'
            : 'Overview';

  const links = [
    {
      to: '/',
      label: 'Overview',
      icon: LayoutDashboard,
      end: true,
    },
    {
      to: '/reports',
      label: isApprover ? 'All reports' : 'My reports',
      icon: ClipboardList,
    },
    ...(isApprover
      ? [
          {
            to: '/queue',
            label: 'Approval queue',
            icon: ShieldCheck,
          },
          {
            to: '/alerts',
            label: 'Stale alerts',
            icon: Bell,
          },
        ]
      : []),
  ];

  function signOut() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      {mobileOpen && (
        <button
          className="mobile-scrim"
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
        />
      )}

      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark">
            <Wallet size={21} />
          </div>

          <div>
            <strong>
              reimburse<span>.</span>
            </strong>
            <small>EXPENSE WORKSPACE</small>
          </div>

          <button
            className="icon-button sidebar-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <div className="workspace-chip">
          <div className="workspace-avatar">B</div>

          <div>
            <strong>BUSY Infotech</strong>
            <small>Company workspace</small>
          </div>

          <ChevronDown size={15} />
        </div>

        <div className="nav-caption">WORKSPACE</div>

        <nav className="side-nav">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <Icon size={18} />

              <span>{label}</span>

              {label === 'Stale alerts' && alertCount > 0 && (
                <span className="nav-count">
                  {alertCount > 99 ? '99+' : alertCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <div className="note-icon">
              <Activity size={16} />
            </div>

            <div>
              <strong>Everything in sync</strong>
              <small>Your workspace is up to date.</small>
            </div>
          </div>

          <button className="profile-row" onClick={signOut}>
            <div className="profile-avatar">
              {user?.name?.slice(0, 1)?.toUpperCase() || 'U'}
            </div>

            <div className="profile-meta">
              <strong>{user?.name || 'User'}</strong>

              <small>
                {user?.role === 'approver' ? 'Approver' : 'Employee'}
              </small>
            </div>

            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>

          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="crumb-divider">/</span>
            <strong>{title}</strong>
          </div>

          <div className="topbar-right">
            <div className="secure-label">
              <span className="secure-pulse" />
              Secure workspace
            </div>

            <div className="topbar-avatar">
              {user?.name?.slice(0, 1)?.toUpperCase() || 'U'}
            </div>
          </div>
        </header>

        <div className="page-container">
          <Outlet />
        </div>

        <footer className="app-footer">
          <span>© 2026 Reimburse · BUSY Infotech</span>

          <span>
            <CircleHelp size={13} />
            Expense operations made clear
          </span>
        </footer>
      </main>
    </div>
  );
}