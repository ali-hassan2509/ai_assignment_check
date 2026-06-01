import { useMemo, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { roleLabel } from '../utils/format';

const allLinks = [
  { to: '/', label: 'Dashboard', roles: ['super_admin', 'school_admin', 'teacher', 'student'] },
  { to: '/schools', label: 'Schools', roles: ['super_admin', 'school_admin'] },
  { to: '/users', label: 'Users', roles: ['super_admin', 'school_admin', 'teacher'] },
  { to: '/assignments', label: 'Assignments', roles: ['super_admin', 'school_admin', 'teacher', 'student'] },
  { to: '/submissions', label: 'Submissions', roles: ['super_admin', 'school_admin', 'teacher', 'student'] },
  { to: '/analytics', label: 'Analytics', roles: ['super_admin', 'school_admin', 'teacher', 'student'] },
  { to: '/settings', label: 'Settings', roles: ['super_admin', 'school_admin', 'teacher', 'student'] },
];

function SidebarContent({ links, onNavigate, user, logout }) {
  return (
    <>
      <div className="rounded-2xl bg-white/10 p-4 text-white/90">
        <p className="text-xs uppercase tracking-[0.18em] text-white/50">Platform</p>
        <h1 className="mt-2 text-xl font-bold">AI Assignment Checker</h1>
        <p className="mt-2 text-sm text-white/70">Automated grading, plagiarism insights, OCR, and AI-powered academic analytics.</p>
      </div>

      <nav className="mt-6 space-y-2">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `block rounded-xl px-4 py-3 text-sm font-medium transition ${
                isActive ? 'bg-white text-slate-900 shadow-sm' : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`
            }
          >
            {link.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto rounded-2xl bg-white/10 p-4 text-white/90">
        <p className="text-sm font-semibold">{user?.first_name} {user?.last_name}</p>
        <p className="mt-1 text-xs text-white/70">{roleLabel(user?.role)}</p>
        {user?.school_name ? <p className="mt-1 text-xs text-white/70">{user.school_name}</p> : null}
        <button
          onClick={logout}
          className="mt-4 w-full rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-100"
        >
          Logout
        </button>
      </div>
    </>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const links = useMemo(
    () => allLinks.filter((link) => link.roles.includes(user?.role)),
    [user?.role]
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen">
        <aside className="hidden w-72 flex-col bg-slate-950 px-5 py-6 lg:flex">
          <SidebarContent links={links} user={user} logout={logout} />
        </aside>

        {mobileOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="w-72 bg-slate-950 px-5 py-6">
              <SidebarContent
                links={links}
                user={user}
                logout={logout}
                onNavigate={() => setMobileOpen(false)}
              />
            </div>
            <button className="flex-1 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          </div>
        ) : null}

        <div className="flex-1">
          <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
            <div className="flex items-center justify-between px-4 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setMobileOpen(true)}
                  className="inline-flex rounded-xl border border-slate-200 p-2 text-slate-700 lg:hidden"
                >
                  ☰
                </button>
                <div>
                  <p className="text-sm text-slate-500">Welcome back</p>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {user?.first_name ? `${user.first_name} ${user.last_name}` : user?.email}
                  </h2>
                </div>
              </div>
              <div className="text-right">
                <p className="text-sm font-medium text-slate-900">{user?.email}</p>
                <p className="text-sm text-slate-500">{roleLabel(user?.role)}</p>
              </div>
            </div>
          </header>

          <main className="px-4 py-6 sm:px-6">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
