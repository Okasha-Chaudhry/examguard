// Exam builder (proposal 6.5): window, questions per topic / difficulty, anti-cheating rules
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, Card, ErrorBox, Field, PageHeader, Spinner, Toggle, useToast, Icon } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { CLIENT_LABELS, toLocalInput } from '../../lib/format';
import { CourseSelect, useCourseChoice } from './shared';

function defaultWindow() {
  const start = new Date(Date.now() + 60 * 60 * 1000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return { opensAt: toLocalInput(start), closesAt: toLocalInput(end) };
}

const EMPTY = {
  title: '',
  bankId: '',
  durationMin: 30,
  ...defaultWindow(),
  maxViolations: 8,
  attendanceRequired: false,
  requiredClient: 'browser',
  shuffle: true,
  webcamRequired: true,
  fullscreenRequired: true,
  blockClipboard: true,
  logOnly: false,
  distribution: [{ topic: '', difficulty: '', type: '', count: 5 }],
};

function matches(q, rule) {
  return (!rule.topic || q.topic === rule.topic) && (!rule.difficulty || q.difficulty === rule.difficulty) && (!rule.type || q.type === rule.type);
}

export default function ExamBuilder() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { courses, courseId, setCourseId, loadingCourses } = useCourseChoice();
  const [form, setForm] = useState(EMPTY);
  const [banks, setBanks] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [loaded, setLoaded] = useState(!examId);
  const [started, setStarted] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');

  // Editing: load the exam
  useEffect(() => {
    if (!examId) return;
    (async () => {
      try {
        const { data } = await api.get('/exams');
        const exam = data.find((e) => String(e.id) === String(examId));
        if (!exam) throw new Error('Exam not found');
        setCourseId(exam.courseId);
        setStarted(exam.attemptCount > 0);
        setPublished(exam.isPublished);
        setForm({
          title: exam.title,
          bankId: exam.bankId,
          durationMin: exam.durationMin,
          opensAt: toLocalInput(exam.opensAt),
          closesAt: toLocalInput(exam.closesAt),
          maxViolations: exam.maxViolations,
          attendanceRequired: exam.attendanceRequired,
          requiredClient: exam.requiredClient,
          shuffle: exam.shuffle,
          webcamRequired: exam.webcamRequired,
          fullscreenRequired: exam.fullscreenRequired,
          blockClipboard: exam.blockClipboard,
          logOnly: exam.logOnly,
          distribution: exam.distribution.map((r) => ({ topic: r.topic || '', difficulty: r.difficulty || '', type: r.type || '', count: r.count })),
        });
        setLoaded(true);
      } catch (err) {
        setError(errorMessage(err));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId]);

  // Banks of the chosen course
  useEffect(() => {
    if (!courseId || !loaded) return;
    api
      .get('/banks', { params: { courseId } })
      .then(({ data }) => {
        setBanks(data);
        setForm((f) => (data.some((b) => String(b.id) === String(f.bankId)) ? f : { ...f, bankId: data[0]?.id || '' }));
      })
      .catch((err) => setError(errorMessage(err)));
  }, [courseId, loaded]);

  // Questions of the chosen bank, to show how many fit each rule
  useEffect(() => {
    if (!form.bankId) return setQuestions([]);
    api.get(`/banks/${form.bankId}/questions`).then(({ data }) => setQuestions(data)).catch(() => setQuestions([]));
  }, [form.bankId]);

  const topics = useMemo(() => [...new Set(questions.map((q) => q.topic))].sort(), [questions]);
  const topicSummary = useMemo(
    () =>
      topics.map((t) => {
        const qs = questions.filter((q) => q.topic === t);
        return { topic: t, total: qs.length, easy: qs.filter((q) => q.difficulty === 'easy').length, medium: qs.filter((q) => q.difficulty === 'medium').length, hard: qs.filter((q) => q.difficulty === 'hard').length };
      }),
    [topics, questions],
  );
  const totalQuestions = form.distribution.reduce((s, r) => s + (Number(r.count) || 0), 0);
  const avgMarks = questions.length ? questions.reduce((s, q) => s + q.marks, 0) / questions.length : 0;

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const setRule = (i, key, value) => setForm((f) => ({ ...f, distribution: f.distribution.map((r, j) => (j === i ? { ...r, [key]: value } : r)) }));

  function body() {
    return {
      courseId: Number(courseId),
      bankId: Number(form.bankId),
      title: form.title.trim(),
      durationMin: Number(form.durationMin),
      opensAt: new Date(form.opensAt).toISOString(),
      closesAt: new Date(form.closesAt).toISOString(),
      maxViolations: Number(form.maxViolations),
      attendanceRequired: form.attendanceRequired,
      requiredClient: form.requiredClient,
      shuffle: form.shuffle,
      webcamRequired: form.webcamRequired,
      fullscreenRequired: form.fullscreenRequired,
      blockClipboard: form.blockClipboard,
      logOnly: form.logOnly,
      distribution: form.distribution.map((r) => ({
        topic: r.topic || undefined,
        difficulty: r.difficulty || undefined,
        type: r.type || undefined,
        count: Number(r.count),
      })),
    };
  }

  async function save(publish) {
    setError('');
    setSaving(publish ? 'publish' : 'draft');
    try {
      let saved;
      if (examId) {
        const b = body();
        delete b.courseId;
        // After students started only these two can change
        const payload = started ? { attendanceRequired: b.attendanceRequired, closesAt: b.closesAt } : b;
        saved = (await api.patch(`/exams/${examId}`, payload)).data;
      } else {
        saved = (await api.post('/exams', body())).data;
      }
      if (publish && !saved.isPublished) await api.post(`/exams/${saved.id}/publish`);
      toast(publish ? 'Exam scheduled and published' : 'Exam saved');
      navigate('/teacher/exams');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving('');
    }
  }

  if (loadingCourses || !loaded) return error ? <ErrorBox message={error} /> : <Spinner />;
  const locked = started; // after students started, most fields are fixed

  return (
    <div>
      <PageHeader
        title={examId ? 'Edit exam' : 'Exam builder'}
        subtitle="Set the window, pull questions per topic, and configure the anti-cheating rules"
        actions={
          <>
            <Link to="/teacher/exams">
              <Button variant="secondary">Cancel</Button>
            </Link>
            <Button variant="secondary" onClick={() => save(false)} loading={saving === 'draft'}>
              {published ? 'Save changes' : 'Save draft'}
            </Button>
            {!published && (
              <Button onClick={() => save(true)} loading={saving === 'publish'}>
                <Icon name="calendar" className="h-4 w-4" /> Schedule exam
              </Button>
            )}
          </>
        }
      />
      {error && (
        <div className="mb-4">
          <ErrorBox message={error} />
        </div>
      )}
      {locked && (
        <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Students have already started this exam. Only the closing time and the attendance rule can be changed.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card title="Exam details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Course">
                <CourseSelect courses={courses.filter((c) => !c.archived)} value={courseId} onChange={setCourseId} className="w-full" />
              </Field>
              <Field label="Question bank">
                <select className="input" value={form.bankId} onChange={(e) => set('bankId')(e.target.value)} disabled={locked}>
                  {banks.length === 0 && <option value="">No bank in this course</option>}
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Exam title">
                  <input className="input" value={form.title} onChange={(e) => set('title')(e.target.value)} placeholder="Mid-Term: Web Engineering" disabled={locked} />
                </Field>
              </div>
              <Field label="Opens at">
                <input className="input" type="datetime-local" value={form.opensAt} onChange={(e) => set('opensAt')(e.target.value)} disabled={locked} />
              </Field>
              <Field label="Closes at">
                <input className="input" type="datetime-local" value={form.closesAt} onChange={(e) => set('closesAt')(e.target.value)} />
              </Field>
              <Field label="Duration (minutes)" hint="Each student's timer, kept on the server">
                <input className="input" type="number" min={1} value={form.durationMin} onChange={(e) => set('durationMin')(e.target.value)} disabled={locked} />
              </Field>
              <Field label="Max violations" hint="Reaching it auto-submits the exam">
                <input className="input" type="number" min={1} value={form.maxViolations} onChange={(e) => set('maxViolations')(e.target.value)} disabled={locked} />
              </Field>
            </div>
          </Card>

          <Card title="Question selection" actions={<span className="text-xs text-slate-500">from bank · {questions.length} questions</span>}>
            {topicSummary.length > 0 && (
              <div className="mb-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase text-slate-500">
                      <th className="py-1">Topic</th>
                      <th>Easy</th>
                      <th>Medium</th>
                      <th>Hard</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topicSummary.map((t) => (
                      <tr key={t.topic} className="border-t border-slate-100">
                        <td className="py-1.5 font-semibold capitalize">{t.topic}</td>
                        <td>{t.easy}</td>
                        <td>{t.medium}</td>
                        <td>{t.hard}</td>
                        <td>{t.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="label">Rules: each student gets this many random questions</div>
            <div className="space-y-2">
              {form.distribution.map((rule, i) => {
                const available = questions.filter((q) => matches(q, rule)).length;
                const tooFew = Number(rule.count) > available;
                return (
                  <div key={i} className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_1fr_90px_auto]">
                    <select className="input" value={rule.topic} onChange={(e) => setRule(i, 'topic', e.target.value)} disabled={locked}>
                      <option value="">Any topic</option>
                      {topics.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                    <select className="input" value={rule.difficulty} onChange={(e) => setRule(i, 'difficulty', e.target.value)} disabled={locked}>
                      <option value="">Any difficulty</option>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                    <select className="input" value={rule.type} onChange={(e) => setRule(i, 'type', e.target.value)} disabled={locked}>
                      <option value="">Any type</option>
                      <option value="mcq">MCQ</option>
                      <option value="true_false">True / False</option>
                      <option value="short_answer">Short answer</option>
                    </select>
                    <input className={`input ${tooFew ? 'border-red-400' : ''}`} type="number" min={1} value={rule.count} onChange={(e) => setRule(i, 'count', e.target.value)} disabled={locked} />
                    <div className="flex items-center gap-2 text-xs">
                      <span className={tooFew ? 'font-semibold text-red-600' : 'text-slate-500'}>{available} available</span>
                      {form.distribution.length > 1 && !locked && (
                        <button className="text-slate-400 hover:text-red-600" onClick={() => setForm((f) => ({ ...f, distribution: f.distribution.filter((_, j) => j !== i) }))}>
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {!locked && (
              <Button size="sm" variant="ghost" className="mt-2" onClick={() => setForm((f) => ({ ...f, distribution: [...f.distribution, { topic: '', difficulty: '', type: '', count: 1 }] }))}>
                + Add rule
              </Button>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Anti-cheating rules">
            <div className="divide-y divide-slate-100">
              <Toggle label="Shuffle questions & options" hint="Unique paper order per student" checked={form.shuffle} onChange={set('shuffle')} />
              <Toggle label="Require webcam" hint="Snapshot every 30-60s and on violations" checked={form.webcamRequired} onChange={set('webcamRequired')} />
              <Toggle label="Force full-screen" hint="Leaving full-screen is logged" checked={form.fullscreenRequired} onChange={set('fullscreenRequired')} />
              <Toggle label="Block copy / paste" hint="Clipboard events blocked and logged" checked={form.blockClipboard} onChange={set('blockClipboard')} />
              <Toggle label="Lockdown on submit only" hint="Violations logged, not blocked" checked={form.logOnly} onChange={set('logOnly')} />
              <Toggle label="Attendance required" hint="Only students you mark present can start" checked={form.attendanceRequired} onChange={set('attendanceRequired')} />
            </div>
            <div className="mt-3">
              <Field label="Delivery mode">
                <select className="input" value={form.requiredClient} onChange={(e) => set('requiredClient')(e.target.value)} disabled={locked}>
                  {Object.entries(CLIENT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="mt-2 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <p>
                  <b className="text-slate-800">Web:</b> nothing to install. Tab switches and other apps are only <i>logged</i>; a web page cannot block other apps or websites.
                </p>
                <p>
                  <b className="text-slate-800">Chrome extension:</b> blocks the banned AI websites and turns off AI extensions during the exam.
                </p>
                <p>
                  <b className="text-slate-800">Lab lockdown app:</b> kiosk window that closes banned apps (ChatGPT, Discord, AnyDesk ...) and finds local AI, VMs and second screens.
                </p>
              </div>
              {form.requiredClient === 'browser' && (
                <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-amber-700">
                  <Icon name="alert" className="mt-0.5 h-3.5 w-3.5" />
                  Banned apps and websites (Security policy) are enforced only in the extension or lab lockdown mode.
                </p>
              )}
            </div>
          </Card>

          <Card title="Summary" className="bg-indigo-50/40">
            <dl className="space-y-2 text-sm">
              <Row label="Questions" value={totalQuestions} />
              <Row label="Max violations" value={form.maxViolations} />
              <Row label="Timer" value="Server-controlled" />
              <Row label="Grading" value={form.distribution.some((r) => r.type === 'short_answer') || questions.some((q) => q.type === 'short_answer') ? 'Auto + manual' : 'Automatic'} />
              <Row label="Approx. total marks" value={Math.round(totalQuestions * avgMarks)} />
            </dl>
            <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
              <Icon name="checkCircle" className="mr-1 inline h-4 w-4 text-emerald-600" /> Each student gets a randomized paper, so leaked screenshots help no one.
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
