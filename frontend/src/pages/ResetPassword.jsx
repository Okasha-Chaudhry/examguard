// Reset password: opened from the link in the email (?token=...)
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Icon } from '../components/ui';
import api, { errorMessage } from '../lib/api';
import { AuthShell } from './Login';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) return setError('Password must be at least 8 characters');
    if (form.password !== form.confirm) return setError('The two passwords are not the same');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/reset-password', { token, password: form.password });
      setDone(data.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <h2 className="text-2xl font-bold text-slate-900">Choose a new password</h2>
      <p className="mt-1 text-sm text-slate-500">You will be signed out on every other device.</p>

      {!token ? (
        <div className="mt-6 rounded-lg bg-red-50 px-3 py-3 text-sm text-red-700">This link is missing its token. Ask for a new reset link.</div>
      ) : done ? (
        <div className="mt-6 space-y-4">
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-800"><Icon name="checkCircle" className="mt-0.5 h-4 w-4" /><span>{done}</span></div>
          <Link to="/login">
            <Button className="w-full" size="lg">
              Sign in →
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="label">New password</span>
            <input className="input" type="password" required minLength={8} value={form.password} onChange={set('password')} autoComplete="new-password" />
          </label>
          <label className="block">
            <span className="label">Repeat new password</span>
            <input className="input" type="password" required value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
          </label>
          {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <Button type="submit" className="w-full" size="lg" loading={loading}>
            Save new password
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm">
        <Link to="/forgot-password" className="font-semibold text-indigo-600">
          Ask for a new link
        </Link>
        <span className="text-slate-300"> · </span>
        <Link to="/login" className="font-semibold text-indigo-600">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
