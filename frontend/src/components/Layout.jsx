// App frame: dark sidebar with the links of the user's role, and the page on the right
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Avatar } from './ui';

const MENUS = {
  student: [
    { section: 'Learning' },
    { to: '/student', label: 'Dashboard', icon: '🏠', end: true },
    { to: '/student/courses', label: 'My Courses', icon: '📚' },
    { to: '/student/exams', label: 'My Exams', icon: '📝' },
    { to: '/student/assignments', label: 'Assignments', icon: '📄' },
    { to: '/student/results', label: 'Results', icon: '📊' },
  ],
  teacher: [
    { section: 'Teaching' },
    { to: '/teacher', label: 'Dashboard', icon: '🏠', end: true },
    { to: '/teacher/courses', label: 'My Courses', icon: '📚' },
    { to: '/teacher/banks', label: 'Question Banks', icon: '🗂️' },
    { to: '/teacher/exams', label: 'Exams', icon: '📝' },
    { section: 'Review' },
    { to: '/teacher/assignments', label: 'Assignments', icon: '📄' },
    { to: '/teacher/announcements', label: 'Announcements', icon: '📣' },
  ],
  admin: [
    { section: 'Administration' },
    { to: '/admin', label: 'Dashboard', icon: '🏠', end: true },
    { to: '/admin/users', label: 'Users', icon: '👥' },
    { to: '/admin/departments', label: 'Departments', icon: '🏛️' },
    { to: '/admin/courses', label: 'All Courses', icon: '📚' },
    { to: '/admin/exams', label: 'All Exams', icon: '📝' },
    { section: 'System' },
    { to: '/admin/policy', label: 'Security Policy', icon: '🛡️' },
    { to: '/admin/audit', label: 'Audit Logs', icon: '📜' },
  ],
};

export function Logo({ light = true }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/shield.svg" alt="" className="h-8 w-8" />
      <span className={`text-lg font-bold ${light ? 'text-white' : 'text-slate-900'}`}>ExamGuard</span>
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menu = MENUS[user.role] || [];

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const sidebar = (
    <aside className="flex h-full w-64 flex-col bg-slate-900 px-4 py-5">
      <div className="mb-6 px-2">
        <Logo />
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto">
        {menu.map((item, i) =>
          item.section ? (
            <div key={i} className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {item.section}
            </div>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? 'bg-blue-600 text-white shadow' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <span className="w-5 text-center">{item.icon}</span>
              {item.label}
            </NavLink>
          ),
        )}
      </nav>
      <div className="mt-4 rounded-xl bg-slate-800 p-3">
        <NavLink to="/profile" onClick={() => setOpen(false)} className="flex items-center gap-3">
          <Avatar name={user.name} color="bg-indigo-500" />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">{user.name}</div>
            <div className="text-xs capitalize text-slate-400">
              {user.role}
              {user.rollNo ? ` · ${user.rollNo}` : ''}
            </div>
          </div>
        </NavLink>
        <button onClick={handleLogout} className="mt-3 w-full rounded-lg bg-slate-700 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-600">
          Log out
        </button>
      </div>
    </aside>
  );

  return (
    <div className="flex min-h-screen">
      <div className="fixed inset-y-0 left-0 z-30 hidden lg:block">{sidebar}</div>
      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden" onClick={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()}>{sidebar}</div>
          <div className="flex-1 bg-slate-900/50" />
        </div>
      )}
      <div className="flex-1 lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button className="text-2xl" onClick={() => setOpen(true)}>
            ☰
          </button>
          <Logo light={false} />
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
