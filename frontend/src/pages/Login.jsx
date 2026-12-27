import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from '../components/Layout';
import { Button } from '../components/ui';
import { errorMessage } from '../lib/api';
import { homePath, useAuth } from '../lib/auth';

const ROLES = [
  { key: 'student', label: 'Student', icon: '🧑‍🎓', demo: 'student@examguard.test' },
  { key: 'teacher', label: 'Teacher', icon: '🧑‍🏫', demo: 'teacher@examguard.test' },
  { key: 'admin', label: 'Admin', icon: '⚙️', demo: 'admin@examguard.test' },
];

const FEATURES = [
  ['🎲', 'Every student gets a unique randomized paper'],
  ['📹', 'Live monitoring with webcam snapshots'],
  ['💾', 'Auto-save & resume, no answer ever lost'],
  ['📊', 'Integrity report with a risk score per attempt'],
];

export function AuthShell({ children }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-slate-900 p-12 lg:flex lg:flex-col lg:justify-center">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-indigo-600/30 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-blue-600/30 blur-3xl" />
        <div className="relative max-w-md">
          <Logo />
          <p className="mt-12 text-xs font-bold uppercase tracking-widest text-indigo-300">Browser-based exam proctoring</p>
          <h1 className="mt-3 text-4xl font-extrabold leading-tight text-white">
            Fair exams,
            <br />
            <span className="text-indigo-300">zero cheating blind spots.</span>
          </h1>
          <p className="mt-4 text-slate-300">
            A free, install-free platform that deters cheating, protects every answer, and gives teachers real evidence, right inside the browser.
          </p>
          <ul className="mt-8 space-y-3">
            {FEATURES.map(([icon, text]) => (
              <li key={text} className="flex items-center gap-3 text-sm text-slate-200">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">{icon}</span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo light={false} />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(email.trim(), password, remember);
      navigate(homePath(user.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const selected = ROLES.find((r) => r.key === role);

  return (
    <AuthShell>
      <h2 className="text-2xl font-bold text-slate-900">Welcome back</h2>
      <p className="mt-1 text-sm text-slate-500">Sign in to continue to your dashboard</p>

      <div className="mt-6 grid grid-cols-3 gap-2">
        {ROLES.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => setRole(r.key)}
            className={`rounded-xl border px-2 py-3 text-center text-xs font-semibold transition ${
              role === r.key ? 'border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-100' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <div className="text-xl">{r.icon}</div>
            {r.label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block">
          <span className="label">Email address</span>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={selected.demo} autoComplete="email" />
        </label>
        <label className="block">
          <span className="label">Password</span>
          <div className="relative">
            <input
              className="input pr-10"
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-sm" onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? '🙈' : '👁️'}
            </button>
          </div>
        </label>
        <div className="flex items-center justify-between text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-slate-600">
            <input type="checkbox" className="h-4 w-4 rounded accent-blue-600" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember me
          </label>
          <Link to="/forgot-password" className="font-semibold text-blue-600 hover:underline">
            Forgot password?
          </Link>
        </div>
        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          Sign in securely →
        </Button>
      </form>

      <button
        type="button"
        className="mt-4 w-full rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-500 hover:bg-slate-50"
        onClick={() => {
          setEmail(selected.demo);
          setPassword('Password123');
        }}
      >
        Use the demo {selected.label.toLowerCase()} account
      </button>

      <p className="mt-6 text-center text-xs text-slate-500">
        New student?{' '}
        <Link to="/register" className="font-semibold text-blue-600">
          Create an account
        </Link>{' '}
        · Protected by JWT sessions
      </p>
    </AuthShell>
  );
}
