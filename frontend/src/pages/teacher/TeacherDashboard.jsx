import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Stat, Icon } from '../../components/ui';
import api from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { examPhase } from './shared';

export default function TeacherDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useLoad(async () => {
    const [courses, exams, announcements] = await Promise.all([api.get('/courses'), api.get('/exams'), api.get('/announcements')]);
    return { courses: courses.data, exams: exams.data, announcements: announcements.data };
  }, []);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  const live = data.exams.filter((e) => examPhase(e).key === 'live');
  const toReview = data.exams.filter((e) => examPhase(e).key === 'closed');
  const students = data.courses.reduce((s, c) => s + (c.studentCount || 0), 0);

  return (
    <div>
      <PageHeader
        title={`Welcome, ${user.name}`}
        subtitle="Your courses, exams and what needs attention"
        actions={
          <Link to="/teacher/exams/new">
            <Button>+ New exam</Button>
          </Link>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon="book" label="Courses" value={data.courses.filter((c) => !c.archived).length} />
        <Stat icon="users" tone="sky" label="Students" value={students} />
        <Stat icon="exam" tone="violet" label="Exams" value={data.exams.length} />
        <Stat icon="radio" tone="red" label="Live now" value={live.length} color={live.length ? 'text-red-600' : 'text-slate-900'} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Live exams" bodyClass="p-0">
            {live.length === 0 ? (
              <Empty icon="clock" title="No exam is running right now" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {live.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div>
                      <div className="font-semibold">{e.title}</div>
                      <div className="text-xs text-slate-500">
                        {e.courseCode} · {e.attemptCount} started · closes {formatDate(e.closesAt)}
                      </div>
                    </div>
                    <Link to={`/teacher/exams/${e.id}/monitor`}>
                      <Button size="sm" variant="danger">
                        <Icon name="radio" className="h-4 w-4" /> Live monitor
                      </Button>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Needs review (closed, results not published)" bodyClass="p-0">
            {toReview.length === 0 ? (
              <Empty icon="checkCircle" title="Nothing waiting" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {toReview.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div>
                      <div className="font-semibold">{e.title}</div>
                      <div className="text-xs text-slate-500">
                        {e.courseCode} · {e.attemptCount} attempts
                      </div>
                    </div>
                    <Link to={`/teacher/exams/${e.id}/results`}>
                      <Button size="sm" variant="secondary">
                        Grade & publish →
                      </Button>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Upcoming" bodyClass="p-0">
            {data.exams.filter((e) => examPhase(e).key === 'scheduled').length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">No scheduled exams.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.exams
                  .filter((e) => examPhase(e).key === 'scheduled')
                  .map((e) => (
                    <li key={e.id} className="px-5 py-3">
                      <div className="text-sm font-semibold">{e.title}</div>
                      <div className="text-xs text-slate-500">Opens {formatDate(e.opensAt)}</div>
                    </li>
                  ))}
              </ul>
            )}
          </Card>
          <Card title="Recent announcements" actions={<Link to="/teacher/announcements" className="text-sm font-semibold text-indigo-600">Manage</Link>} bodyClass="p-0">
            {data.announcements.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">No announcements yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.announcements.slice(0, 5).map((a) => (
                  <li key={a.id} className="px-5 py-3">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      {a.title} <Badge>{a.courseCode}</Badge>
                    </div>
                    <div className="text-xs text-slate-500">{formatDate(a.createdAt)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
