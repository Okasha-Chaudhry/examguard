// Assignments with AI grading (Claude): the AI suggests a score and reason, the teacher approves
import { useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useConfirm, useToast, Icon } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { formatDate, toLocalInput } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { PairRow } from './ExamResults';
import { CourseSelect, useCourseChoice } from './shared';

const STATUS = { submitted: ['Submitted', 'gray'], ai_graded: ['AI graded', 'purple'], approved: ['Approved', 'green'] };

function emptyForm() {
  return { title: '', description: '', rubric: '', maxMarks: 10, dueAt: toLocalInput(new Date(Date.now() + 7 * 86400000)) };
}

export default function TeacherAssignments() {
  const toast = useToast();
  const confirm = useConfirm();
  const { courses, courseId, setCourseId, loadingCourses } = useCourseChoice();
  const list = useLoad(() => (courseId ? api.get('/assignments', { params: { courseId } }) : Promise.resolve([])), [courseId]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState(null);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { ...form, maxMarks: Number(form.maxMarks), dueAt: new Date(form.dueAt).toISOString() };
      delete body.id;
      if (form.id) await api.patch(`/assignments/${form.id}`, body);
      else await api.post('/assignments', { ...body, courseId: Number(courseId) });
      toast(form.id ? 'Assignment updated' : 'Assignment created');
      setForm(null);
      list.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function action(fn, message) {
    try {
      await fn();
      toast(message);
      list.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (loadingCourses) return <Spinner />;
  const open = (list.data || []).find((a) => a.id === openId);

  return (
    <div>
      <PageHeader
        title="Assignments"
        subtitle="AI-assisted grading: Claude suggests a score with a reason, you approve the final marks"
        actions={
          <>
            <CourseSelect courses={courses} value={courseId} onChange={setCourseId} />
            <Button onClick={() => setForm(emptyForm())} disabled={!courseId}>
              + New assignment
            </Button>
          </>
        }
      />
      {open ? (
        <Submissions assignment={open} onBack={() => setOpenId(null)} onChanged={list.reload} />
      ) : list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorBox message={list.error} onRetry={list.reload} />
      ) : list.data.length === 0 ? (
        <Card>
          <Empty icon="file" title="No assignments in this course" />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.data.map((a) => (
            <Card key={a.id}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-lg font-semibold">{a.title}</h3>
                <div className="flex gap-1">
                  {a.isPublished ? <Badge color="green">Published</Badge> : <Badge>Draft</Badge>}
                  {a.resultsPublished && <Badge color="blue">Results out</Badge>}
                </div>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-slate-600">{a.description}</p>
              <div className="mt-2 text-xs text-slate-500">
                Due {formatDate(a.dueAt)} · {a.maxMarks} marks
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setOpenId(a.id)}>
                  Submissions →
                </Button>
                {!a.isPublished && (
                  <Button size="sm" variant="success" onClick={() => action(() => api.post(`/assignments/${a.id}/publish`), 'Assignment published')}>
                    Publish
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setForm({ id: a.id, title: a.title, description: a.description, rubric: a.rubric || '', maxMarks: a.maxMarks, dueAt: toLocalInput(a.dueAt) })}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-600"
                  onClick={async () => (await confirm(`Delete "${a.title}" and all its submissions?`)) && action(() => api.delete(`/assignments/${a.id}`), 'Assignment deleted')}
                >
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!form} wide title={form?.id ? 'Edit assignment' : 'New assignment'} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={save} className="space-y-4">
            <Field label="Title">
              <input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Task / question">
              <textarea className="input min-h-28" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label="Rubric (the AI grader follows this)" hint="e.g. 4 marks for the definition, 1 mark per correct example, 2 marks for clarity">
              <textarea className="input min-h-24" value={form.rubric} onChange={(e) => setForm({ ...form, rubric: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Max marks">
                <input className="input" type="number" min={1} required value={form.maxMarks} onChange={(e) => setForm({ ...form, maxMarks: e.target.value })} />
              </Field>
              <Field label="Due at">
                <input className="input" type="datetime-local" required value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} />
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

function Submissions({ assignment, onBack, onChanged }) {
  const toast = useToast();
  const subs = useLoad(() => api.get(`/assignments/${assignment.id}/submissions`), [assignment.id]);
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(null);
  const [plagiarism, setPlagiarism] = useState(null);

  async function aiGrade(s) {
    setBusy(`ai-${s.id}`);
    try {
      await api.post(`/submissions/${s.id}/ai-grade`);
      toast('AI grading done');
      subs.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function approve(s) {
    const e = edits[s.id] || {};
    const body = {};
    if (e.score !== undefined && e.score !== '') body.score = Number(e.score);
    if (e.feedback !== undefined) body.feedback = e.feedback;
    setBusy(`ok-${s.id}`);
    try {
      await api.patch(`/submissions/${s.id}/approve`, body);
      toast(`Marks approved for ${s.student.name}`);
      subs.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function publishResults() {
    setBusy('publish');
    try {
      await api.post(`/assignments/${assignment.id}/publish-results`);
      toast('Results published to students');
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function checkPlagiarism() {
    setBusy('plag');
    try {
      const { data } = await api.get(`/assignments/${assignment.id}/plagiarism`);
      setPlagiarism(data);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button className="text-sm font-semibold text-slate-500 hover:text-slate-800" onClick={onBack}>
          ← All assignments
        </button>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={checkPlagiarism} loading={busy === 'plag'}>
            <Icon name="search" className="h-4 w-4" /> Plagiarism check
          </Button>
          {!assignment.resultsPublished && (
            <Button onClick={publishResults} loading={busy === 'publish'}>
              Publish results
            </Button>
          )}
        </div>
      </div>
      <Card title={assignment.title} className="mb-4">
        <p className="whitespace-pre-line text-sm text-slate-700">{assignment.description}</p>
        {assignment.rubric && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600"><b>Rubric:</b> {assignment.rubric}</p>}
      </Card>

      {plagiarism && (
        <Card title={`Plagiarism: ${plagiarism.pairs.length} similar pair(s)`} className="mb-4">
          {plagiarism.pairs.length === 0 ? (
            <p className="text-sm text-slate-500">No similar submissions at {plagiarism.threshold}%.</p>
          ) : (
            <div className="space-y-2">
              {plagiarism.pairs.map((p, i) => (
                <PairRow key={i} pair={p} />
              ))}
            </div>
          )}
        </Card>
      )}

      {subs.loading ? (
        <Spinner />
      ) : subs.error ? (
        <ErrorBox message={subs.error} />
      ) : subs.data.length === 0 ? (
        <Card>
          <Empty icon="inbox" title="No submissions yet" />
        </Card>
      ) : (
        <div className="space-y-4">
          {subs.data.map((s) => {
            const [label, color] = STATUS[s.status];
            const e = edits[s.id] || {};
            return (
              <Card key={s.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{s.student.name}</div>
                    <div className="text-xs text-slate-500">
                      {s.student.rollNo} · submitted {formatDate(s.submittedAt)}
                    </div>
                  </div>
                  <Badge color={color}>{label}</Badge>
                </div>
                <div className="mt-3 max-h-48 overflow-y-auto whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm">{s.text}</div>
                <div className="mt-3 rounded-lg border border-violet-200 bg-violet-50/60 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-violet-800"><Icon name="sparkles" className="mr-1 inline h-4 w-4" />AI suggestion {s.aiScore !== null && s.aiScore !== undefined ? `: ${s.aiScore} / ${assignment.maxMarks}` : ''}</span>
                    {s.status !== 'approved' && (
                      <Button size="sm" variant="secondary" onClick={() => aiGrade(s)} loading={busy === `ai-${s.id}`}>
                        {s.aiScore == null ? 'Run AI grading' : 'Run again'}
                      </Button>
                    )}
                  </div>
                  {s.aiReason && <p className="mt-1 text-violet-900">{s.aiReason}</p>}
                  {s.aiError && <p className="mt-1 text-red-600">AI not available: {s.aiError}. Type the score yourself and approve.</p>}
                </div>
                {s.status === 'approved' ? (
                  <div className="mt-3 text-sm">
                    <b>Final marks: {s.finalScore} / {assignment.maxMarks}</b>
                    {s.feedback && <span className="text-slate-600"> · {s.feedback}</span>}
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      className="input w-24 py-1.5"
                      type="number"
                      min={0}
                      max={assignment.maxMarks}
                      step={0.5}
                      placeholder={s.aiScore ?? 'score'}
                      value={e.score ?? ''}
                      onChange={(ev) => setEdits({ ...edits, [s.id]: { ...e, score: ev.target.value } })}
                    />
                    <span className="text-sm text-slate-500">/ {assignment.maxMarks}</span>
                    <input
                      className="input min-w-60 flex-1 py-1.5"
                      placeholder="Feedback for the student"
                      value={e.feedback ?? s.feedback ?? ''}
                      onChange={(ev) => setEdits({ ...edits, [s.id]: { ...e, feedback: ev.target.value } })}
                    />
                    <Button size="sm" variant="success" onClick={() => approve(s)} loading={busy === `ok-${s.id}`}>
                      {e.score === undefined || e.score === '' ? 'Accept AI score' : 'Approve'}
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
