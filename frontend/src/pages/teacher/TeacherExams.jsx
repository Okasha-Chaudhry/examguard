import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, useConfirm, useToast, Icon } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { CLIENT_LABELS, formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { examPhase, questionCount } from './shared';

export function ExamTable({ exams, reload, showCourse = true }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(null);

  async function publish(exam) {
    if (!(await confirm(`Publish "${exam.title}"? Students of the course will see it and get a reminder email.`, { title: 'Publish exam', confirmText: 'Publish', danger: false }))) return;
    setBusy(exam.id);
    try {
      await api.post(`/exams/${exam.id}/publish`);
      toast('Exam published');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function remove(exam) {
    if (!(await confirm(`Cancel and delete "${exam.title}"? This only works if no student has started it.`))) return;
    try {
      await api.delete(`/exams/${exam.id}`);
      toast('Exam deleted');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr>
            <th className="table-head">Exam</th>
            <th className="table-head">Window</th>
            <th className="table-head">Rules</th>
            <th className="table-head">Status</th>
            <th className="table-head text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {exams.map((e) => {
            const phase = examPhase(e);
            return (
              <tr key={e.id}>
                <td className="table-cell">
                  <div className="font-semibold">{e.title}</div>
                  <div className="text-xs text-slate-500">
                    {showCourse && e.courseCode ? `${e.courseCode} · ` : ''}
                    {questionCount(e)} questions · {e.durationMin} min · {e.attemptCount ?? 0} attempts
                  </div>
                </td>
                <td className="table-cell text-xs text-slate-600">
                  {formatDate(e.opensAt)}
                  <br />→ {formatDate(e.closesAt)}
                </td>
                <td className="table-cell">
                  <div className="flex max-w-56 flex-wrap gap-1">
                    <Badge>{CLIENT_LABELS[e.requiredClient]}</Badge>
                    <Badge>max {e.maxViolations}</Badge>
                    {e.webcamRequired && <Badge color="red">webcam</Badge>}
                    {e.attendanceRequired && <Badge color="purple">attendance</Badge>}
                  </div>
                </td>
                <td className="table-cell">
                  <Badge color={phase.color} dot>
                    {phase.label}
                  </Badge>
                </td>
                <td className="table-cell">
                  <div className="flex flex-wrap justify-end gap-1">
                    {phase.key === 'draft' && (
                      <Button size="sm" onClick={() => publish(e)} loading={busy === e.id}>
                        Publish
                      </Button>
                    )}
                    {phase.key === 'live' && (
                      <Link to={`/teacher/exams/${e.id}/monitor`}>
                        <Button size="sm" variant="danger">
                          <Icon name="radio" className="h-4 w-4" /> Monitor
                        </Button>
                      </Link>
                    )}
                    {phase.key !== 'draft' && (
                      <Link to={`/teacher/exams/${e.id}/results`}>
                        <Button size="sm" variant="secondary">
                          Results
                        </Button>
                      </Link>
                    )}
                    {phase.key !== 'published' && (
                      <Link to={`/teacher/exams/${e.id}/attendance`}>
                        <Button size="sm" variant="secondary">
                          Attendance
                        </Button>
                      </Link>
                    )}
                    {phase.key === 'scheduled' && (
                      <Link to={`/teacher/exams/${e.id}/monitor`}>
                        <Button size="sm" variant="secondary">
                          Monitor
                        </Button>
                      </Link>
                    )}
                    <Link to={`/teacher/exams/${e.id}/edit`}>
                      <Button size="sm" variant="ghost">
                        Edit
                      </Button>
                    </Link>
                    {!e.attemptCount && (
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(e)}>
                        Delete
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function TeacherExams() {
  const { data: exams, loading, error, reload } = useLoad(() => api.get('/exams'), []);
  const [filter, setFilter] = useState('all');

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const shown = exams.filter((e) => filter === 'all' || examPhase(e).key === filter);

  return (
    <div>
      <PageHeader
        title="Exams"
        subtitle="Build, publish, monitor and grade your exams"
        actions={
          <Link to="/teacher/exams/new">
            <Button>+ New exam</Button>
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {['all', 'draft', 'scheduled', 'live', 'closed', 'published'].map((f) => (
          <Button key={f} size="sm" variant={filter === f ? 'primary' : 'secondary'} onClick={() => setFilter(f)} className="capitalize">
            {f}
          </Button>
        ))}
      </div>
      <Card bodyClass="p-0">
        {shown.length === 0 ? (
          <Empty icon="exam" title="No exams here">
            <Link to="/teacher/exams/new">
              <Button>Build an exam</Button>
            </Link>
          </Empty>
        ) : (
          <ExamTable exams={shown} reload={reload} />
        )}
      </Card>
    </div>
  );
}
