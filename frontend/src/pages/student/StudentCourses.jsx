import { useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

export default function StudentCourses() {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [openCourse, setOpenCourse] = useState(null);
  const { data: courses, loading, error, reload } = useLoad(() => api.get('/courses'), []);
  const feed = useLoad(() => (openCourse ? api.get('/announcements', { params: { courseId: openCourse } }) : Promise.resolve([])), [openCourse]);

  async function join(e) {
    e.preventDefault();
    setJoining(true);
    try {
      const { data } = await api.post('/courses/join', { joinCode: code.trim() });
      toast(data.message);
      setCode('');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div>
      <PageHeader title="My courses" subtitle="Join a course with the code your teacher gives you" />
      <Card className="mb-6">
        <form onSubmit={join} className="flex flex-wrap items-end gap-3">
          <label className="block flex-1">
            <span className="label">Course join code</span>
            <input
              className="input font-mono uppercase tracking-widest"
              maxLength={6}
              placeholder="e.g. FSWD26"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              required
            />
          </label>
          <Button type="submit" loading={joining}>
            Join course
          </Button>
        </form>
      </Card>

      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : courses.length === 0 ? (
        <Card>
          <Empty icon="book" title="No courses yet" text="Enter a join code above to join your first course." />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {courses.map((c) => (
            <Card key={c.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Badge color="blue">{c.code}</Badge>
                  <h3 className="mt-2 text-lg font-semibold">{c.title}</h3>
                  <p className="text-sm text-slate-500">
                    {c.teacherName}
                    {c.semester ? ` · ${c.semester}` : ''}
                    {c.section ? ` · Section ${c.section}` : ''}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Joined {formatDate(c.joinedAt)}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setOpenCourse(openCourse === c.id ? null : c.id)}>
                  {openCourse === c.id ? 'Hide feed' : 'Course feed'}
                </Button>
              </div>
              {openCourse === c.id && (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  {feed.loading ? (
                    <Spinner />
                  ) : !feed.data?.length ? (
                    <p className="text-sm text-slate-500">No announcements in this course yet.</p>
                  ) : (
                    <ul className="space-y-3">
                      {feed.data.map((a) => (
                        <li key={a.id} className="rounded-lg bg-slate-50 p-3">
                          <div className="text-sm font-semibold">{a.title}</div>
                          <div className="mt-1 whitespace-pre-line text-sm text-slate-600">{a.body}</div>
                          <div className="mt-1 text-xs text-slate-400">{formatDate(a.createdAt)}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
