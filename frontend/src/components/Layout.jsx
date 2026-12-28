// App frame: dark sidebar with the links of the user's role, and the page on the right
import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Avatar } from './ui';
import { Icon } from './icons';

const MENUS = {
  student: [
    { section: 'Learning' },
    { to: '/student', label: 'Dashboard', icon: 'dashboard', end: true },
    { to: '/student/courses', label: 'My Courses', icon: 'book' },
    { to: '/student/exams', label: 'My Exams', icon: 'exam' },
    { to: '/student/assignments', label: 'Assignments', icon: 'file' },
    { to: '/student/results', label: 'Results', icon: 'chart' },
  ],
  teacher: [
    { section: 'Teaching' },
    { to: '/teacher', label: 'Dashboard', icon: 'dashboard', end: true },
    { to: '/teacher/courses', label: 'My Courses', icon: 'book' },
    { to: '/teacher/banks', label: 'Question Banks', icon: 'folder' },
    { to: '/teacher/exams', label: 'Exams', icon: 'exam' },
    { section: 'Review' },
    { to: '/teacher/assignments', label: 'Assignments', icon: 'file' },
    { to: '/teacher/announcements', label: 'Announcements', icon: 'megaphone' },
  ],
  admin: [
    { section: 'Administration' },
    { to: '/admin', label: 'Dashboard', icon: 'dashboard', end: true },
    { to: '/admin/users', label: 'Users', icon: 'users' },
    { to: '/admin/departments', label: 'Departments', icon: 'building' },
    { to: '/admin/courses', label: 'All Courses', icon: 'book' },
    { to: '/admin/exams', label: 'All Exams', icon: 'exam' },
    { section: 'System' },
    { to: '/admin/policy', label: 'Security Policy', icon: 'shield' },
    { to: '/admin/audit', label: 'Audit Logs', icon: 'list' },
  ],
};

export function Logo({ light = true }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/shield.svg" alt="" className="h-8 w-8" />
      <div className="leading-tight">
        <span className={`block text-[15px] font-semibold tracking-tight ${light ? 'text-white' : 'text-slate-900'}`}>ExamGuard</span>
        <span className={`block text-[11px] font-medium ${light ? 'text-slate-400' : 'text-slate-500'}`}>Secure assessments</span>
      </div>
    </div>
  );
}

const ROLE_LABEL = { student: 'Student portal', teacher: 'Teacher workspace', admin: 'Administration' };

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const menu = MENUS[user.role] || [];
  const current = [...menu].filter((m) => m.to && (m.end ? pathname === m.to : pathname.startsWith(m.to))).sort((a, b) => b.to.length - a.to.length)[0];

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const sidebar = (
    <aside className="flex h-full w-64 flex-col border-r border-white/5 bg-[#0b1020] px-3 py-5">
      <div className="mb-6 px-3">
        <Logo />
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto">
        {menu.map((item, i) =>
          item.section ? (
            <div key={i} className="px-3 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {item.section}
            </div>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? 'bg-white/[0.08] text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-indigo-400" />}
                  <Icon name={item.icon} className={`h-[18px] w-[18px] ${isActive ? 'text-indigo-300' : 'text-slate-500 group-hover:text-slate-300'}`} />
                  {item.label}
                </>
              )}
            </NavLink>
          ),
        )}
      </nav>
      <div className="mt-4 border-t border-white/5 pt-4">
        <NavLink to="/profile" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/[0.04]">
          <Avatar name={user.name} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-white">{user.name}</div>
            <div className="truncate text-xs capitalize text-slate-500">
              {user.role}
              {user.rollNo ? ` · ${user.rollNo}` : ''}
            </div>
          </div>
        </NavLink>
        <button
          onClick={handleLogout}
          className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 transition hover:bg-white/[0.04] hover:text-white"
        >
          <Icon name="logout" className="h-[18px] w-[18px] text-slate-500" />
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
          <div className="flex-1 bg-slate-950/50 backdrop-blur-sm" />
        </div>
      )}
      <div className="min-w-0 flex-1 lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200/80 bg-white/80 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <button className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <div className="flex min-w-0 items-center gap-1.5 text-sm">
            <span className="hidden text-slate-500 sm:inline">{ROLE_LABEL[user.role]}</span>
            {current && (
              <>
                <Icon name="chevronRight" className="hidden h-3.5 w-3.5 text-slate-300 sm:block" />
                <span className="truncate font-medium text-slate-900">{current.label}</span>
              </>
            )}
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Secure session
            </span>
            <NavLink to="/profile" className="flex items-center gap-2 rounded-full p-0.5 hover:bg-slate-100" title="Profile">
              <Avatar name={user.name} />
            </NavLink>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
