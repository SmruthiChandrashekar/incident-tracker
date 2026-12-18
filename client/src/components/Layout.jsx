import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth/useAuth.js';

const LINKS = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/incidents', label: 'Incidents' },
  { to: '/services', label: 'Services' },
];

function navClass({ isActive }) {
  return `rounded-md px-3 py-2 text-sm font-medium ${
    isActive ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
  }`;
}

// The frame around every logged-in page: top bar with navigation, then the page itself.
export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen">
      <header className="bg-slate-900">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <span className="flex items-center gap-2 font-semibold text-white">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" aria-hidden="true" />
              Incident Tracker
            </span>
            <nav className="flex gap-1">
              {LINKS.map((link) => (
                <NavLink key={link.to} to={link.to} end={link.end} className={navClass}>
                  {link.label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-300">
            <span>{user.name}</span>
            <button
              type="button"
              onClick={() => logout()}
              className="rounded-md px-3 py-2 hover:bg-slate-800 hover:text-white"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
