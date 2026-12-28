import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useConfirm, useToast, Icon } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { useLoad } from '../../lib/useLoad';

const EMPTY = { title: '', code: '', semester: '' };

export default function TeacherCourses() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data: courses, loading, error, reload } = useLoad(() => api.get('/courses'), []);
  const [form, setForm] = useState(null); // null = closed, {} = new, {id} = edit
  const [saving, setSaving] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { title: form.title, code: form.code, semester: form.semester };
      if (form.id) await api.patch(`/courses/${form.id}`, body);
      else await api.post('/courses', body);
      toast(form.id ? 'Course updated' : 'Course created');
      setForm(null);
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function setArchived(course, archived) {
    try {
      await api.patch(`/courses/${course.id}`, { archived });
      toast(archived ? 'Course archived. Students no longer see it.' : 'Course restored');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function remove(course) {
    if (!(await confirm(`Delete ${course.code}? This only works for a course without exams, banks or assignments.`))) return;
    try {
      await api.delete(`/courses/${course.id}`);
      toast('Course deleted');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const visible = courses.filter((c) => showArchived || !c.archived);

  return (
    <div>
      <PageHeader
        title="My courses"
        subtitle="Create courses and share the join code with your students"
        actions={
          <>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
            </label>
            <Button onClick={() => setForm({ ...EMPTY })}>+ New course</Button>
          </>
        }
      />
      {visible.length === 0 ? (
        <Card>
          <Empty icon="book" title="No courses yet" text="Create your first course and give students its join code.">
            <Button onClick={() => setForm({ ...EMPTY })}>Create a course</Button>
          </Empty>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((c) => (
            <Card key={c.id} className={c.archived ? 'opacity-70' : ''}>
              <div className="flex items-start justify-between">
                <Badge color="blue">{c.code}</Badge>
                {c.archived && <Badge color="gray">Archived</Badge>}
              </div>
              <Link to={`/teacher/courses/${c.id}`} className="mt-2 block text-lg font-semibold hover:text-indigo-700">
                {c.title}
              </Link>
              <div className="text-sm text-slate-500">{c.semester || 'No semester set'}</div>
              <div className="mt-4 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Join code</div>
                  <div className="font-mono text-lg font-bold tracking-widest">{c.joinCode}</div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(c.joinCode);
                    toast('Join code copied');
                  }}
                >
                  Copy
                </Button>
              </div>
              <div className="mt-3 flex gap-4 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5"><Icon name="users" className="h-3.5 w-3.5" />{c.studentCount} students</span>
                <span className="inline-flex items-center gap-1.5"><Icon name="exam" className="h-3.5 w-3.5" />{c.examCount} exams</span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to={`/teacher/courses/${c.id}`}>
                  <Button size="sm">Open</Button>
                </Link>
                <Button size="sm" variant="secondary" onClick={() => setForm({ id: c.id, title: c.title, code: c.code, semester: c.semester || '' })}>
                  Edit
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setArchived(c, !c.archived)}>
                  {c.archived ? 'Restore' : 'Archive'}
                </Button>
                <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(c)}>
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!form} title={form?.id ? 'Edit course' : 'New course'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-4">
            <Field label="Course title">
              <input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Web Engineering" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Course code">
                <input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="CS-301" />
              </Field>
              <Field label="Semester">
                <input className="input" value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} placeholder="Fall 2026" />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
