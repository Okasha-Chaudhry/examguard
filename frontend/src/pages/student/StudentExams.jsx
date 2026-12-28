import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Tabs, Icon } from '../../components/ui';
import api from '../../lib/api';
import { CLIENT_LABELS, formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { examStatus } from './examStatus';

export default function StudentExams() {
  const [tab, setTab] = useState('active');
  const { data: exams, loading, error, reload } = useLoad(() => api.get('/exams'), []);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  const groups = {
    active: exams.filter((e) => ['open', 'continue'].includes(examStatus(e).key)),
    upcoming: exams.filter((e) => examStatus(e).key === 'upcoming'),
    past: exams.filter((e) => ['submitted', 'closed'].includes(examStatus(e).key)),
  };
  const list = groups[tab];

  return (
    <div>
      <PageHeader title="My exams" subtitle="Exams of the courses you joined" />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { key: 'active', label: `Open now (${groups.active.length})` },
          { key: 'upcoming', label: `Upcoming (${groups.upcoming.length})` },
          { key: 'past', label: `Past (${groups.past.length})` },
        ]}
      />
      {list.length === 0 ? (
        <Card>
          <Empty icon="exam" title="Nothing here" text="Exams appear here when your teacher publishes them." />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((exam) => {
            const status = examStatus(exam);
            return (
              <Card key={exam.id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      {exam.courseCode} · {exam.courseTitle}
                    </div>
                    <h3 className="mt-1 text-lg font-semibold">{exam.title}</h3>
                  </div>
                  <Badge color={status.color} dot>
                    {status.label}
                  </Badge>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-slate-400">Opens</dt>
                    <dd>{formatDate(exam.opensAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">Closes</dt>
                    <dd>{formatDate(exam.closesAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">Duration</dt>
                    <dd>{exam.durationMin} minutes</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">Mode</dt>
                    <dd>{CLIENT_LABELS[exam.requiredClient]}</dd>
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {exam.webcamRequired && <Badge color="red"><Icon name="video" className="h-3 w-3" /> Webcam</Badge>}
                  {exam.fullscreenRequired && <Badge color="blue"><Icon name="maximize" className="h-3 w-3" /> Full-screen</Badge>}
                  {exam.blockClipboard && <Badge color="amber"><Icon name="clipboard" className="h-3 w-3" /> No copy/paste</Badge>}
                  <Badge>Max {exam.maxViolations} violations</Badge>
                  {exam.attendanceRequired && <Badge color="purple">Attendance needed</Badge>}
                </div>
                {status.action && (
                  <Link to={`/exam/${exam.id}`} className="mt-4 block">
                    <Button className="w-full">{status.action} →</Button>
                  </Link>
                )}
                {status.key === 'submitted' && (
                  <p className="mt-4 text-sm text-slate-500">
                    {exam.resultsPublished ? (
                      <Link to="/student/results" className="font-semibold text-indigo-600">
                        Result published, view it →
                      </Link>
                    ) : (
                      'Your result will appear when your teacher publishes it.'
                    )}
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
