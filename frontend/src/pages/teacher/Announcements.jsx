// Announcements CRUD: post, edit and delete course news
import { useState } from 'react';
import { Button, Card, Empty, ErrorBox, Field, PageHeader, Spinner, useConfirm, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { CourseSelect, useCourseChoice } from './shared';

export function AnnouncementsPanel({ courseId }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useLoad(() => (courseId ? api.get('/announcements', { params: { courseId } }) : Promise.resolve([])), [courseId]);
  const [form, setForm] = useState({ title: '', body: '' });
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  async function post(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/announcements', { courseId: Number(courseId), ...form });
      setForm({ title: '', body: '' });
      toast('Announcement posted');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit() {
    try {
      await api.patch(`/announcements/${editing.id}`, { title: editing.title, body: editing.body });
      setEditing(null);
      toast('Announcement updated');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function remove(a) {
    if (!(await confirm(`Delete "${a.title}"?`))) return;
    try {
      await api.delete(`/announcements/${a.id}`);
      toast('Announcement deleted');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <Card title="Post an announcement">
        <form onSubmit={post} className="space-y-3">
          <Field label="Title">
            <input className="input" required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <Field label="Message">
            <textarea className="input min-h-32" required value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          </Field>
          <Button type="submit" loading={saving} disabled={!courseId}>
            Post
          </Button>
        </form>
      </Card>
      <Card title="Course feed" bodyClass="p-0">
        {loading ? (
          <Spinner />
        ) : error ? (
          <div className="p-4">
            <ErrorBox message={error} onRetry={reload} />
          </div>
        ) : data.length === 0 ? (
          <Empty icon="megaphone" title="No announcements yet" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.map((a) => (
              <li key={a.id} className="px-5 py-4">
                {editing?.id === a.id ? (
                  <div className="space-y-2">
                    <input className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                    <textarea className="input min-h-24" value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={saveEdit}>
                        Save
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="font-semibold">{a.title}</div>
                      <div className="flex shrink-0 gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEditing({ id: a.id, title: a.title, body: a.body })}>
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(a)}>
                          Delete
                        </Button>
                      </div>
                    </div>
                    <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{a.body}</p>
                    <div className="mt-1 text-xs text-slate-400">
                      {a.teacherName} · {formatDate(a.createdAt)}
                      {a.updatedAt && ' · edited'}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function Announcements() {
  const { courses, courseId, setCourseId, loadingCourses } = useCourseChoice();
  if (loadingCourses) return <Spinner />;
  return (
    <div>
      <PageHeader title="Announcements" subtitle="News for the students of a course" actions={<CourseSelect courses={courses} value={courseId} onChange={setCourseId} />} />
      {courses.length === 0 ? <Card><Empty icon="book" title="Create a course first" /></Card> : <AnnouncementsPanel courseId={courseId} />}
    </div>
  );
}
