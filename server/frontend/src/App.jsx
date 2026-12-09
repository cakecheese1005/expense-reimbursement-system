import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import { Loading } from './components/Feedback';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import ReportsPage from './pages/ReportsPage';
import CreateReportPage from './pages/CreateReportPage';
import ReportDetailPage from './pages/ReportDetailPage';
import QueuePage from './pages/QueuePage';
import AlertsPage from './pages/AlertsPage';

function Protected({ children, approverOnly = false }) {
  const { user, loading, isApprover } = useAuth();
  if (loading) return <Loading/>;
  if (!user) return <Navigate to="/login" replace/>;
  if (approverOnly && !isApprover) return <Navigate to="/" replace/>;
  return children;
}

function AuthOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Loading/>;
  return user ? <Navigate to="/" replace/> : children;
}

function AppRoutes() {
  return <Routes>
    <Route path="/login" element={<AuthOnly><AuthPage mode="login"/></AuthOnly>}/>
    <Route path="/register" element={<AuthOnly><AuthPage mode="register"/></AuthOnly>}/>
    <Route element={<Protected><Layout/></Protected>}>
      <Route index element={<DashboardPage/>}/>
      <Route path="reports" element={<ReportsPage/>}/>
      <Route path="reports/new" element={<CreateReportPage/>}/>
      <Route path="reports/:id" element={<ReportDetailPage/>}/>
      <Route path="queue" element={<Protected approverOnly><QueuePage/></Protected>}/>
      <Route path="alerts" element={<Protected approverOnly><AlertsPage/></Protected>}/>
    </Route>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes>;
}

export default function App() {
  return <AuthProvider><AppRoutes/></AuthProvider>;
}
