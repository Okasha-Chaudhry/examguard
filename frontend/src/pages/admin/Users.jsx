import { useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useConfirm, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLoad } from '../../lib/useLoad';

const ROLE_COLORS = { admin: 'red', teacher: 'purple', student: 'blue' };

export default function Users() {
  const toast = useToast();
  const confirm = useConfirm();
  const { user: me } = useAuth();
  const { data, loading, error, reload } = useLoad(async () => {
    const [users, departments] = await Promise.all([api.get('/admin/users'), api.get('/admin/departments')]);
    return { users: users.data, departments: departments.data };
  }, []);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState({ role: '', search: '' });

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = {
        name: form.name,
        email: form.email,
        role: form.role,
        rollNo: form.rollNo || null,
        departmentId: form.departmentId ? Number(form.departmentId) : null,
      };
      if (form.password) body.password = form.password;
      if (form.id) await api.patch(`/admin/users/${form.id}`, body);
      else await api.post('/admin/users', body);
      toast(form.id ? 'User updated' : 'User created');
      setForm(null);
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function setActive(u, isActive) {
    try {
      await api.patch(`/admin/users/${u.id}`, { isActive });
      toast(isActive ? `${u.name} unblocked` : `${u.name} blocked`);
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function remove(u) {
    if (!(await confirm(`Delete ${u.name}? A user with exams or courses cannot be deleted: block them instead.`))) return;
    try {
      await api.delete(`/admin/users/${u.id}`);
      toast('User deleted');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const dept = (id) => data.departments.find((d) => d.id === id);
  const users = data.users.filter(
    (u) => (!filter.role || u.role === filter.role) && (!filter.search || `${u.name} ${u.email} ${u.rollNo || ''}`.toLowerCase().includes(filter.search.toLowerCase())),
  );

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle="Create teachers and students, edit roles, block accounts and reset passwords"
        actions={<Button onClick={() => setForm({ name: '', email: '', role: 'teacher', rollNo: '', departmentId: '', password: '' })}>+ New user</Button>}
      />
      <Card
        bodyClass="p-0"
        title={
          <div className="flex flex-wrap gap-2">
            <input className="input w-64 py-1.5" placeholder="Search..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
            <select className="input w-auto py-1.5" value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value })}>
              <option value="">All roles</option>
              <option value="admin">Admins</option>
              <option value="teacher">Teachers</option>
              <option value="student">Students</option>
            </select>
          </div>
        }
      >
        {users.length === 0 ? (
          <Empty icon="users" title="No users found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-head">Name</th>
                  <th className="table-head">Email</th>
                  <th className="table-head">Role</th>
                  <th className="table-head">Roll no</th>
                  <th className="table-head">Department</th>
                  <th className="table-head">Status</th>
                  <th className="table-head text-right" />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className={u.isActive ? '' : 'bg-slate-50 text-slate-400'}>
                    <td className="table-cell font-semibold">{u.name}</td>
                    <td className="table-cell">{u.email}</td>
                    <td className="table-cell">
                      <Badge color={ROLE_COLORS[u.role]}>{u.role}</Badge>
                    </td>
                    <td className="table-cell font-mono">{u.rollNo || '-'}</td>
                    <td className="table-cell">{dept(u.departmentId)?.code || '-'}</td>
                    <td className="table-cell">{u.isActive ? <Badge color="green">Active</Badge> : <Badge color="red">Blocked</Badge>}</td>
                    <td className="table-cell">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setForm({ id: u.id, name: u.name, email: u.email, role: u.role, rollNo: u.rollNo || '', departmentId: u.departmentId || '', password: '' })}
                        >
                          Edit
                        </Button>
                        {u.id !== me.id && (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => setActive(u, !u.isActive)}>
                              {u.isActive ? 'Block' : 'Unblock'}
                            </Button>
                            <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(u)}>
                              Delete
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!form} title={form?.id ? 'Edit user' : 'New user'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-4">
            <Field label="Full name">
              <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Email">
              <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Role">
                <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                  <option value="admin">Admin</option>
                </select>
              </Field>
              <Field label="Roll number">
                <input className="input" value={form.rollNo} onChange={(e) => setForm({ ...form, rollNo: e.target.value })} placeholder="students only" />
              </Field>
            </div>
            <Field label="Department">
              <select className="input" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">None</option>
                {data.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={form.id ? 'Reset password (leave empty to keep)' : 'Password'} hint="At least 8 characters">
              <input className="input" type="password" required={!form.id} minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
