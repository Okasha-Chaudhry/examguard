import { useState } from 'react';
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner, useConfirm, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { useLoad } from '../../lib/useLoad';

export default function Departments() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/departments'), []);
  const [form, setForm] = useState({ name: '', code: '' });
  const [editing, setEditing] = useState(null);

  async function add(e) {
    e.preventDefault();
    try {
      await api.post('/admin/departments', form);
      setForm({ name: '', code: '' });
      toast('Department added');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function saveEdit() {
    try {
      await api.patch(`/admin/departments/${editing.id}`, { name: editing.name, code: editing.code });
      setEditing(null);
      toast('Department updated');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function remove(d) {
    if (!(await confirm(`Delete ${d.name}? This only works if no user or course uses it.`))) return;
    try {
      await api.delete(`/admin/departments/${d.id}`);
      toast('Department deleted');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  return (
    <div>
      <PageHeader title="Departments" subtitle="Teachers, students and courses can belong to a department" />
      <Card className="mb-6">
        <form onSubmit={add} className="flex flex-wrap items-end gap-3">
          <label className="block flex-1">
            <span className="label">Name</span>
            <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Computer Science" />
          </label>
          <label className="block w-40">
            <span className="label">Code</span>
            <input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="CS" />
          </label>
          <Button type="submit">Add department</Button>
        </form>
      </Card>
      <Card bodyClass="p-0">
        {data.length === 0 ? (
          <Empty icon="building" title="No departments yet" />
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-head">Code</th>
                <th className="table-head">Name</th>
                <th className="table-head" />
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id}>
                  {editing?.id === d.id ? (
                    <>
                      <td className="table-cell">
                        <input className="input w-28 py-1" value={editing.code} onChange={(e) => setEditing({ ...editing, code: e.target.value })} />
                      </td>
                      <td className="table-cell">
                        <input className="input py-1" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                      </td>
                      <td className="table-cell text-right">
                        <Button size="sm" onClick={saveEdit}>
                          Save
                        </Button>{' '}
                        <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
                          Cancel
                        </Button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="table-cell font-mono font-semibold">{d.code}</td>
                      <td className="table-cell">{d.name}</td>
                      <td className="table-cell text-right">
                        <Button size="sm" variant="secondary" onClick={() => setEditing({ ...d })}>
                          Edit
                        </Button>{' '}
                        <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(d)}>
                          Delete
                        </Button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
