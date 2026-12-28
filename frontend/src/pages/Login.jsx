import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from '../components/Layout';
import { Button, Icon } from '../components/ui';
import { errorMessage } from '../lib/api';
import { homePath, useAuth } from '../lib/auth';

const ROLES = [
  { key: 'student', label: 'Student', icon: 'cap', demo: 'student@examguard.test' },
  { key: 'teacher', label: 'Teacher', icon: 'presentation', demo: 'teacher@examguard.test' },
  { key: 'admin', label: 'Admin', icon: 'settings', demo: 'admin@examguard.test' },
];

const FEATURES = [
  ['shuffle', 'Randomized papers', 'Every student gets a unique question order.'],
  ['video', 'Live proctoring', 'Real-time violations and webcam snapshots.'],
  ['save', 'Auto-save & resume', 'Answers are saved every few seconds.'],
  ['shieldCheck', 'Integrity reports', 'A risk score and evidence per attempt.'],
];

export function AuthShell({ children }) {
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-[#0b1020] p-12 lg:flex lg:flex-col">
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '44px 44px' }}
        />
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-indigo-600/25 blur-3xl" />
        <div className="absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="relative">
          <Logo />
        </div>
        <div className="relative my-auto max-w-lg py-12">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-indigo-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Browser-based exam proctoring
          </span>
          <h1 className="mt-6 text-[42px] font-semibold leading-[1.1] tracking-tight text-white">
            Fair exams with
            <br />
            <span className="bg-gradient-to-r from-indigo-300 to-violet-300 bg-clip-text text-transparent">no cheating blind spots.</span>
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-slate-400">
            An install-free platform that deters cheating, protects every answer and gives teachers real evidence, right inside the browser.
          </p>
          <div className="mt-10 grid grid-cols-2 gap-3">
            {FEATURES.map(([icon, title, text]) => (
              <div key={title} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300">
                  <Icon name={icon} className="h-4 w-4" />
                </span>
                <div className="mt-3 text-sm font-medium text-white">{title}</div>
                <div className="mt-0.5 text-xs leading-relaxed text-slate-400">{text}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative text-xs text-slate-500">© {new Date().getFullYear()} ExamGuard · Full Stack Web Development project</div>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[380px]">
          <div className="mb-10 lg:hidden">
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
      <h2 className="text-[28px] font-semibold tracking-tight text-slate-900">Welcome back</h2>
      <p className="mt-1 text-sm text-slate-500">Sign in to continue to your dashboard.</p>

      <div className="mt-8 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {ROLES.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => setRole(r.key)}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium transition ${
              role === r.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon name={r.icon} className="h-4 w-4" />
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
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              <Icon name={showPassword ? 'eyeOff' : 'eye'} className="h-4 w-4" />
            </button>
          </div>
        </label>
        <div className="flex items-center justify-between text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-slate-600">
            <input type="checkbox" className="h-4 w-4 rounded accent-indigo-600" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember me
          </label>
          <Link to="/forgot-password" className="font-semibold text-indigo-600 hover:underline">
            Forgot password?
          </Link>
        </div>
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <Icon name="alert" className="mt-0.5 h-4 w-4" />
            {error}
          </div>
        )}
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          <Icon name="lock" className="h-4 w-4" />
          Sign in
        </Button>
      </form>

      <button
        type="button"
        className="mt-3 w-full rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs font-medium text-slate-500 transition hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700"
        onClick={() => {
          setEmail(selected.demo);
          setPassword('Password123');
        }}
      >
        Use the demo {selected.label.toLowerCase()} account
      </button>

      <p className="mt-8 text-center text-sm text-slate-500">
        New student?{' '}
        <Link to="/register" className="font-semibold text-indigo-600 hover:text-indigo-700">
          Create an account
        </Link>
      </p>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-slate-400">
        <Icon name="shieldCheck" className="h-3.5 w-3.5" />
        Protected by encrypted JWT sessions
      </p>
    </AuthShell>
  );
}
