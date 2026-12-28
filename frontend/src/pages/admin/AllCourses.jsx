import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, useConfirm, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

export default function AllCourses() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/courses'), []);

  async function setArchived(c, archived) {
    try {
      await api.patch(`/courses/${c.id}`, { archived });
      toast(archived ? 'Course archived' : 'Course restored');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function remove(c) {
    if (!(await confirm(`Delete ${c.code}? Only an empty course can be deleted.`))) return;
    try {
      await api.delete(`/courses/${c.id}`);
      toast('Course deleted');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  return (
    <div>
      <PageHeader title="All courses" subtitle="Every course in the system" />
      <Card bodyClass="p-0">
        {data.length === 0 ? (
          <Empty icon="book" title="No courses yet" text="Teachers create courses from their dashboard." />
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-head">Code</th>
                <th className="table-head">Title</th>
                <th className="table-head">Teacher</th>
                <th className="table-head">Join code</th>
                <th className="table-head">Created</th>
                <th className="table-head" />
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className={c.archived ? 'text-slate-400' : ''}>
                  <td className="table-cell font-semibold">
                    {c.code} {c.archived && <Badge>archived</Badge>}
                  </td>
                  <td className="table-cell">{c.title}</td>
                  <td className="table-cell">{c.teacherName}</td>
                  <td className="table-cell font-mono">{c.joinCode}</td>
                  <td className="table-cell text-sm">{formatDate(c.createdAt)}</td>
                  <td className="table-cell">
                    <div className="flex justify-end gap-1">
                      <Link to={`/teacher/courses/${c.id}`}>
                        <Button size="sm" variant="secondary">
                          Open
                        </Button>
                      </Link>
                      <Button size="sm" variant="ghost" onClick={() => setArchived(c, !c.archived)}>
                        {c.archived ? 'Restore' : 'Archive'}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(c)}>
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
