import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { AuthShell } from './Login';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', rollNo: '', password: '', confirm: '' });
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
      await register({ name: form.name.trim(), email: form.email.trim(), rollNo: form.rollNo.trim(), password: form.password });
      navigate('/student/courses', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <h2 className="text-2xl font-bold text-slate-900">Create a student account</h2>
      <p className="mt-1 text-sm text-slate-500">Teachers get their account from the admin.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block">
          <span className="label">Full name</span>
          <input className="input" required value={form.name} onChange={set('name')} />
        </label>
        <label className="block">
          <span className="label">Email address</span>
          <input className="input" type="email" required value={form.email} onChange={set('email')} />
        </label>
        <label className="block">
          <span className="label">Roll number</span>
          <input className="input" required value={form.rollNo} onChange={set('rollNo')} placeholder="e.g. 241828" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Password</span>
            <input className="input" type="password" required value={form.password} onChange={set('password')} />
          </label>
          <label className="block">
            <span className="label">Confirm</span>
            <input className="input" type="password" required value={form.confirm} onChange={set('confirm')} />
          </label>
        </div>
        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-xs text-slate-500">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-indigo-600">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
