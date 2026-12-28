// Forgot password: ask for a reset link by email
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Icon } from '../components/ui';
import api, { errorMessage } from '../lib/api';
import { AuthShell } from './Login';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: email.trim() });
      setResult(data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <h2 className="text-2xl font-bold text-slate-900">Forgot password</h2>
      <p className="mt-1 text-sm text-slate-500">Enter your account email and we will send you a link to choose a new password.</p>

      {result ? (
        <div className="mt-6 space-y-3">
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-800"><Icon name="mail" className="mt-0.5 h-4 w-4" /><span>{result.message} The link expires in 30 minutes.</span></div>
          {!result.emailEnabled && (
            <div className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-800">
              Email is not set up on this server yet, so no email can be sent. Ask your admin to reset your password from the Users page.
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="label">Email address</span>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
          {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <Button type="submit" className="w-full" size="lg" loading={loading}>
            Send reset link
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="font-semibold text-indigo-600">
          ← Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}
