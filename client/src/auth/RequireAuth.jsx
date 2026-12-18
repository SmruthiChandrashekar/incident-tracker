import { Navigate, Outlet, useLocation } from 'react-router';
import { Spinner } from '../components/Spinner.jsx';
import { useAuth } from './useAuth.js';

// Wraps every page that needs a logged-in user.
export function RequireAuth() {
  const { user, checking } = useAuth();
  const location = useLocation();

  if (checking) return <Spinner label="Checking your session…" />;

  if (!user) {
    // Remember where they were going, so login can send them back there.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
