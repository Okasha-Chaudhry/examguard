import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Tabs, useConfirm, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { AnnouncementsPanel } from './Announcements';
import { examPhase } from './shared';

export default function CourseDetail() {
  const { courseId } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('roster');
  const course = useLoad(async () => {
    const { data } = await api.get('/courses');
    const found = data.find((c) => String(c.id) === String(courseId));
    if (!found) throw new Error('Course not found');
    return found;
  }, [courseId]);
  const roster = useLoad(() => api.get(`/courses/${courseId}/roster`), [courseId]);
  const exams = useLoad(() => api.get('/exams', { params: { courseId } }), [courseId]);
  const [sections, setSections] = useState({});

  async function saveSection(student) {
    try {
      await api.patch(`/courses/${courseId}/students/${student.id}`, { section: sections[student.id] ?? student.section ?? '' });
      toast(`Section saved for ${student.name}`);
      roster.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function removeStudent(student) {
    if (!(await confirm(`Remove ${student.name} from this course? Their old attempts are kept.`))) return;
    try {
      await api.delete(`/courses/${courseId}/students/${student.id}`);
      toast('Student removed');
      roster.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (course.loading) return <Spinner />;
  if (course.error) return <ErrorBox message={course.error} />;
  const c = course.data;

  return (
    <div>
      <PageHeader
        title={c.title}
        subtitle={`${c.code}${c.semester ? ` · ${c.semester}` : ''} · join code ${c.joinCode}`}
        actions={
          <Link to="/teacher/exams/new">
            <Button>+ New exam</Button>
          </Link>
        }
      >
        {c.archived && <Badge color="gray">Archived</Badge>}
      </PageHeader>
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { key: 'roster', label: `Class roster (${roster.data?.length ?? 0})` },
          { key: 'announcements', label: 'Announcements' },
          { key: 'exams', label: `Exams (${exams.data?.length ?? 0})` },
        ]}
      />

      {tab === 'roster' && (
        <Card bodyClass="p-0">
          {roster.loading ? (
            <Spinner />
          ) : roster.error ? (
            <div className="p-4">
              <ErrorBox message={roster.error} />
            </div>
          ) : roster.data.length === 0 ? (
            <Empty icon="users" title="No students yet" text={`Give students the join code ${c.joinCode}.`} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-head">Roll no</th>
                    <th className="table-head">Name</th>
                    <th className="table-head">Email</th>
                    <th className="table-head">Section</th>
                    <th className="table-head">Joined</th>
                    <th className="table-head" />
                  </tr>
                </thead>
                <tbody>
                  {roster.data.map((s) => (
                    <tr key={s.id}>
                      <td className="table-cell font-mono">{s.rollNo}</td>
                      <td className="table-cell font-semibold">{s.name}</td>
                      <td className="table-cell text-slate-500">{s.email}</td>
                      <td className="table-cell">
                        <div className="flex gap-1">
                          <input
                            className="input w-20 py-1"
                            value={sections[s.id] ?? s.section ?? ''}
                            onChange={(e) => setSections({ ...sections, [s.id]: e.target.value })}
                            placeholder="-"
                          />
                          {(sections[s.id] ?? s.section ?? '') !== (s.section ?? '') && (
                            <Button size="sm" onClick={() => saveSection(s)}>
                              Save
                            </Button>
                          )}
                        </div>
                      </td>
                      <td className="table-cell text-slate-500">{formatDate(s.joinedAt)}</td>
                      <td className="table-cell text-right">
                        <Button size="sm" variant="ghost" className="text-red-600" onClick={() => removeStudent(s)}>
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'announcements' && <AnnouncementsPanel courseId={courseId} />}

      {tab === 'exams' && (
        <Card bodyClass="p-0">
          {exams.loading ? (
            <Spinner />
          ) : exams.data.length === 0 ? (
            <Empty icon="exam" title="No exams in this course" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {exams.data.map((e) => {
                const phase = examPhase(e);
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div>
                      <div className="font-semibold">{e.title}</div>
                      <div className="text-xs text-slate-500">
                        {formatDate(e.opensAt)} → {formatDate(e.closesAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge color={phase.color}>{phase.label}</Badge>
                      <Link to={`/teacher/exams/${e.id}/results`}>
                        <Button size="sm" variant="secondary">
                          Results
                        </Button>
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
