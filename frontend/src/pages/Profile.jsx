import { useState } from 'react';
import { Avatar, Button, Card, Field, PageHeader, useToast } from '../components/ui';
import api, { errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';

export default function Profile() {
  const { user, updateUser, saveSession } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [changing, setChanging] = useState(false);

  async function saveProfile(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.patch('/auth/me', { name: name.trim() });
      updateUser(data);
      toast('Profile updated');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    if (pw.newPassword.length < 8) return toast('New password must be at least 8 characters', 'error');
    if (pw.newPassword !== pw.confirm) return toast('The new passwords are not the same', 'error');
    setChanging(true);
    try {
      const { data } = await api.patch('/auth/password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      saveSession(data); // the server gives a new token: other devices are logged out
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      toast('Password changed. Other devices were logged out.');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setChanging(false);
    }
  }

  return (
    <div>
      <PageHeader title="My profile" subtitle="Your account details and password" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Account">
          <div className="mb-5 flex items-center gap-4">
            <Avatar name={user.name} color="bg-indigo-500" />
            <div>
              <div className="font-semibold">{user.name}</div>
              <div className="text-sm capitalize text-slate-500">
                {user.role}
                {user.rollNo ? ` · Roll ${user.rollNo}` : ''}
              </div>
            </div>
          </div>
          <form onSubmit={saveProfile} className="space-y-4">
            <Field label="Full name">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field label="Email" hint="Only the admin can change the email.">
              <input className="input" value={user.email} disabled />
            </Field>
            <Button type="submit" loading={saving}>
              Save changes
            </Button>
          </form>
        </Card>
        <Card title="Change password">
          <form onSubmit={changePassword} className="space-y-4">
            <Field label="Current password">
              <input className="input" type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            </Field>
            <Field label="New password" hint="At least 8 characters">
              <input className="input" type="password" required value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
            </Field>
            <Field label="Confirm new password">
              <input className="input" type="password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </Field>
            <Button type="submit" loading={changing}>
              Change password
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
