import { Link } from 'react-router-dom';
import { Card, ErrorBox, PageHeader, Spinner, Stat, Icon } from '../../components/ui';
import api from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

export default function AdminDashboard() {
  const { data, loading, error, reload } = useLoad(async () => {
    const [users, courses, exams, logs, departments] = await Promise.all([
      api.get('/admin/users'),
      api.get('/admin/courses'),
      api.get('/exams'),
      api.get('/admin/audit-logs'),
      api.get('/admin/departments'),
    ]);
    return { users: users.data, courses: courses.data, exams: exams.data, logs: logs.data, departments: departments.data };
  }, []);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const byRole = (r) => data.users.filter((u) => u.role === r).length;

  return (
    <div>
      <PageHeader title="Admin dashboard" subtitle="Departments, users, courses and system settings" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat icon="cap" label="Students" value={byRole('student')} />
        <Stat icon="presentation" tone="violet" label="Teachers" value={byRole('teacher')} />
        <Stat icon="building" tone="violet" label="Departments" value={data.departments.length} />
        <Stat icon="book" label="Courses" value={data.courses.length} />
        <Stat icon="exam" tone="violet" label="Exams" value={data.exams.length} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Recent activity" className="lg:col-span-2" actions={<Link to="/admin/audit" className="text-sm font-semibold text-indigo-600">All logs →</Link>} bodyClass="p-0">
          <ul className="divide-y divide-slate-100">
            {data.logs.slice(0, 10).map((l, i) => (
              <li key={i} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                <span>
                  <b>{l.userName || 'Deleted user'}</b> {l.action}
                </span>
                <span className="shrink-0 text-xs text-slate-400">{formatDate(l.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Quick links" bodyClass="p-3">
          {[
            ['/admin/users', 'Add a teacher or student', 'users'],
            ['/admin/departments', 'Manage departments', 'building'],
            ['/admin/policy', 'Violation weights & banned apps', 'shield'],
            ['/admin/exams', 'Review any exam', 'exam'],
          ].map(([to, label, icon]) => (
            <Link key={to} to={to} className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 group-hover:bg-indigo-50 group-hover:text-indigo-600">
                <Icon name={icon} className="h-4 w-4" />
              </span>
              <span className="flex-1">{label}</span>
              <Icon name="chevronRight" className="h-4 w-4 text-slate-300 group-hover:text-slate-500" />
            </Link>
          ))}
          <div className="mt-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            {byRole('admin')} admin account(s) · {data.users.filter((u) => !u.isActive).length} blocked account(s)
          </div>
        </Card>
      </div>
    </div>
  );
}
