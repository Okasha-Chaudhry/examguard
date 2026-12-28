import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Stat } from '../../components/ui';
import api from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, percent } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { examStatus } from './examStatus';

export default function StudentDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useLoad(async () => {
    const [courses, exams, results, announcements] = await Promise.all([
      api.get('/courses'),
      api.get('/exams'),
      api.get('/results/me'),
      api.get('/announcements'),
    ]);
    return { courses: courses.data, exams: exams.data, results: results.data, announcements: announcements.data };
  }, []);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  const active = data.exams.filter((e) => ['open', 'continue', 'upcoming'].includes(examStatus(e).key));
  const avg = data.results.length
    ? Math.round(data.results.reduce((s, r) => s + percent(r.totalScore, r.maxScore), 0) / data.results.length)
    : null;

  return (
    <div>
      <PageHeader title={`Welcome back, ${user.name.split(' ')[0]}`} subtitle="Here is what is happening in your courses" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon="book" label="Courses" value={data.courses.length} />
        <Stat icon="exam" tone="violet" label="Open & upcoming exams" value={active.length} />
        <Stat icon="chart" tone="sky" label="Published results" value={data.results.length} />
        <Stat icon="target" tone="violet" label="Average score" value={avg === null ? '-' : `${avg}%`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Your exams" className="lg:col-span-2" actions={<Link to="/student/exams" className="text-sm font-semibold text-indigo-600">View all →</Link>} bodyClass="p-0">
          {active.length === 0 ? (
            <Empty icon="checkCircle" title="No open exams" text="When your teacher publishes an exam it shows up here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {active.map((exam) => {
                const status = examStatus(exam);
                return (
                  <li key={exam.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div>
                      <div className="font-semibold">{exam.title}</div>
                      <div className="text-xs text-slate-500">
                        {exam.courseCode} · {exam.durationMin} min · closes {formatDate(exam.closesAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge color={status.color} dot>
                        {status.label}
                      </Badge>
                      {status.action && (
                        <Link to={`/exam/${exam.id}`}>
                          <Button size="sm">{status.action}</Button>
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Announcements" bodyClass="p-0">
          {data.announcements.length === 0 ? (
            <Empty icon="inbox" title="No announcements yet" />
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {data.announcements.slice(0, 8).map((a) => (
                <li key={a.id} className="px-5 py-3">
                  <div className="text-sm font-semibold">{a.title}</div>
                  <div className="mt-0.5 line-clamp-3 whitespace-pre-line text-sm text-slate-600">{a.body}</div>
                  <div className="mt-1 text-xs text-slate-400">
                    {a.courseCode} · {a.teacherName} · {formatDate(a.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {data.courses.length === 0 && (
        <Card className="mt-6">
          <Empty icon="key" title="You have not joined a course yet" text="Ask your teacher for the 6-character course code.">
            <Link to="/student/courses">
              <Button>Join a course</Button>
            </Link>
          </Empty>
        </Card>
      )}
    </div>
  );
}
