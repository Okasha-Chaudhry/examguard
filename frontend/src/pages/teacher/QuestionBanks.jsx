// Question banks and questions (MCQ, true/false, short answer) with topic, difficulty and marks
import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useConfirm, useToast, Icon } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { useLoad } from '../../lib/useLoad';
import { CourseSelect, useCourseChoice } from './shared';

const TYPE_LABELS = { mcq: 'MCQ', true_false: 'True / False', short_answer: 'Short answer' };
const DIFF_COLORS = { easy: 'green', medium: 'amber', hard: 'red' };
const EMPTY_Q = { type: 'mcq', text: '', topic: '', difficulty: 'medium', options: ['', '', '', ''], correctAnswer: '', marks: 1 };

export default function QuestionBanks() {
  const toast = useToast();
  const confirm = useConfirm();
  const { courses, courseId, setCourseId, loadingCourses } = useCourseChoice();
  const banks = useLoad(() => (courseId ? api.get('/banks', { params: { courseId } }) : Promise.resolve([])), [courseId]);
  const [bankId, setBankId] = useState(null);
  const questions = useLoad(() => (bankId ? api.get(`/banks/${bankId}/questions`) : Promise.resolve([])), [bankId]);
  const [bankForm, setBankForm] = useState(null);
  const [qForm, setQForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState({ topic: '', type: '', difficulty: '', search: '' });

  useEffect(() => {
    const list = banks.data || [];
    if (!list.some((b) => b.id === bankId)) setBankId(list[0]?.id || null);
  }, [banks.data, bankId]);

  const topics = useMemo(() => [...new Set((questions.data || []).map((q) => q.topic))].sort(), [questions.data]);
  const shown = (questions.data || []).filter(
    (q) =>
      (!filter.topic || q.topic === filter.topic) &&
      (!filter.type || q.type === filter.type) &&
      (!filter.difficulty || q.difficulty === filter.difficulty) &&
      (!filter.search || q.text.toLowerCase().includes(filter.search.toLowerCase())),
  );

  async function saveBank(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (bankForm.id) await api.patch(`/banks/${bankForm.id}`, { name: bankForm.name });
      else {
        const { data } = await api.post('/banks', { courseId: Number(courseId), name: bankForm.name });
        setBankId(data.id);
      }
      toast(bankForm.id ? 'Bank renamed' : 'Bank created');
      setBankForm(null);
      banks.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function deleteBank(bank) {
    if (!(await confirm(`Delete the bank "${bank.name}" and all its questions?`))) return;
    try {
      await api.delete(`/banks/${bank.id}`);
      toast('Bank deleted');
      banks.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  function openQuestion(q) {
    if (!q) return setQForm({ ...EMPTY_Q, options: [...EMPTY_Q.options] });
    setQForm({
      id: q.id,
      type: q.type,
      text: q.text,
      topic: q.topic,
      difficulty: q.difficulty,
      options: q.type === 'mcq' ? [...q.options] : ['', '', '', ''],
      correctAnswer: q.correctAnswer || '',
      marks: q.marks,
    });
  }

  async function saveQuestion(e) {
    e.preventDefault();
    const body = { type: qForm.type, text: qForm.text.trim(), topic: qForm.topic.trim(), difficulty: qForm.difficulty, marks: Number(qForm.marks) };
    if (qForm.type === 'mcq') {
      body.options = qForm.options.map((o) => o.trim()).filter(Boolean);
      if (body.options.length < 2) return toast('An MCQ needs at least 2 options', 'error');
      if (!body.options.includes(qForm.correctAnswer.trim())) return toast('Choose the correct option', 'error');
      body.correctAnswer = qForm.correctAnswer.trim();
    } else if (qForm.type === 'true_false') {
      if (!['True', 'False'].includes(qForm.correctAnswer)) return toast('Choose True or False', 'error');
      body.correctAnswer = qForm.correctAnswer;
    }
    setSaving(true);
    try {
      if (qForm.id) await api.patch(`/banks/questions/${qForm.id}`, body);
      else await api.post(`/banks/${bankId}/questions`, body);
      toast(qForm.id ? 'Question updated' : 'Question added');
      setQForm(null);
      questions.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function deleteQuestion(q) {
    if (!(await confirm('Delete this question? Papers already given to students keep their copy.'))) return;
    try {
      await api.delete(`/banks/questions/${q.id}`);
      toast('Question deleted');
      questions.reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (loadingCourses) return <Spinner />;
  const bank = (banks.data || []).find((b) => b.id === bankId);

  return (
    <div>
      <PageHeader title="Question banks" subtitle="A shared pool of questions. Each student gets a different random paper from it." actions={<CourseSelect courses={courses} value={courseId} onChange={setCourseId} />} />

      {courses.length === 0 ? (
        <Card>
          <Empty icon="book" title="Create a course first" />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <Card title="Banks" actions={<Button size="sm" onClick={() => setBankForm({ name: '' })}>+ New</Button>} bodyClass="p-2">
            {banks.loading ? (
              <Spinner />
            ) : (banks.data || []).length === 0 ? (
              <p className="p-3 text-sm text-slate-500">No banks in this course.</p>
            ) : (
              banks.data.map((b) => (
                <button
                  key={b.id}
                  onClick={() => setBankId(b.id)}
                  className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium ${b.id === bankId ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-50'}`}
                >
                  <Icon name="folder" className="h-4 w-4 opacity-70" /> {b.name}
                </button>
              ))
            )}
          </Card>

          <div>
            {!bank ? (
              <Card>
                <Empty icon="folder" title="Create a question bank" text="For example: Mid-term pool, Quiz 1 pool.">
                  <Button onClick={() => setBankForm({ name: '' })}>+ New bank</Button>
                </Empty>
              </Card>
            ) : (
              <Card
                title={`${bank.name} · ${(questions.data || []).length} questions`}
                actions={
                  <>
                    <Button size="sm" variant="secondary" onClick={() => setBankForm({ id: bank.id, name: bank.name })}>
                      Rename
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => deleteBank(bank)}>
                      Delete bank
                    </Button>
                    <Button size="sm" onClick={() => openQuestion(null)}>
                      + Add question
                    </Button>
                  </>
                }
                bodyClass="p-0"
              >
                <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
                  <input className="input w-48 py-1.5" placeholder="Search..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
                  <select className="input w-auto py-1.5" value={filter.topic} onChange={(e) => setFilter({ ...filter, topic: e.target.value })}>
                    <option value="">All topics</option>
                    {topics.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <select className="input w-auto py-1.5" value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })}>
                    <option value="">All types</option>
                    {Object.entries(TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select className="input w-auto py-1.5" value={filter.difficulty} onChange={(e) => setFilter({ ...filter, difficulty: e.target.value })}>
                    <option value="">All difficulties</option>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
                {questions.loading ? (
                  <Spinner />
                ) : questions.error ? (
                  <div className="p-4">
                    <ErrorBox message={questions.error} />
                  </div>
                ) : shown.length === 0 ? (
                  <Empty icon="help" title="No questions" text="Add MCQ, true/false and short-answer questions." />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {shown.map((q) => (
                      <li key={q.id} className="flex items-start justify-between gap-4 px-5 py-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap gap-1.5">
                            <Badge color="purple">{TYPE_LABELS[q.type]}</Badge>
                            <Badge color="blue">{q.topic}</Badge>
                            <Badge color={DIFF_COLORS[q.difficulty]}>{q.difficulty}</Badge>
                            <Badge>
                              {q.marks} mark{q.marks === 1 ? '' : 's'}
                            </Badge>
                          </div>
                          <p className="mt-2 font-medium">{q.text}</p>
                          {q.type !== 'short_answer' && (
                            <div className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-500">
                              {q.options.map((o) => (
                                <span key={o} className={o === q.correctAnswer ? 'font-semibold text-emerald-700' : ''}>
                                  {o === q.correctAnswer ? '✓ ' : '• '}
                                  {o}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <Button size="sm" variant="secondary" onClick={() => openQuestion(q)}>
                            Edit
                          </Button>
                          <Button size="sm" variant="ghost" className="text-red-600" onClick={() => deleteQuestion(q)}>
                            Delete
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>
        </div>
      )}

      <Modal open={!!bankForm} title={bankForm?.id ? 'Rename bank' : 'New question bank'} onClose={() => setBankForm(null)}>
        {bankForm && (
          <form onSubmit={saveBank} className="space-y-4">
            <Field label="Bank name">
              <input className="input" required value={bankForm.name} onChange={(e) => setBankForm({ ...bankForm, name: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setBankForm(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!qForm} wide title={qForm?.id ? 'Edit question' : 'Add question'} onClose={() => setQForm(null)}>
        {qForm && (
          <form onSubmit={saveQuestion} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Type">
                <select className="input" value={qForm.type} onChange={(e) => setQForm({ ...qForm, type: e.target.value, correctAnswer: '' })} disabled={!!qForm.id}>
                  {Object.entries(TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Topic">
                <input className="input" required list="topic-list" value={qForm.topic} onChange={(e) => setQForm({ ...qForm, topic: e.target.value })} placeholder="react" />
                <datalist id="topic-list">
                  {topics.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </Field>
              <Field label="Difficulty">
                <select className="input" value={qForm.difficulty} onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value })}>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </Field>
              <Field label="Marks">
                <input className="input" type="number" min={0} required value={qForm.marks} onChange={(e) => setQForm({ ...qForm, marks: e.target.value })} />
              </Field>
            </div>
            <Field label="Question">
              <textarea className="input min-h-24" required value={qForm.text} onChange={(e) => setQForm({ ...qForm, text: e.target.value })} />
            </Field>

            {qForm.type === 'mcq' && (
              <div>
                <span className="label">Options (select the correct one)</span>
                <div className="space-y-2">
                  {qForm.options.map((opt, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correct"
                        checked={opt !== '' && opt.trim() === qForm.correctAnswer.trim()}
                        onChange={() => setQForm({ ...qForm, correctAnswer: opt })}
                      />
                      <input
                        className="input"
                        value={opt}
                        placeholder={`Option ${'ABCDEFGH'[i]}`}
                        onChange={(e) => {
                          const options = [...qForm.options];
                          const wasCorrect = options[i] === qForm.correctAnswer;
                          options[i] = e.target.value;
                          setQForm({ ...qForm, options, correctAnswer: wasCorrect ? e.target.value : qForm.correctAnswer });
                        }}
                      />
                      {qForm.options.length > 2 && (
                        <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => setQForm({ ...qForm, options: qForm.options.filter((_, j) => j !== i) })}>
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {qForm.options.length < 8 && (
                  <Button type="button" size="sm" variant="ghost" className="mt-2" onClick={() => setQForm({ ...qForm, options: [...qForm.options, ''] })}>
                    + Add option
                  </Button>
                )}
              </div>
            )}
            {qForm.type === 'true_false' && (
              <div>
                <span className="label">Correct answer</span>
                <div className="flex gap-3">
                  {['True', 'False'].map((v) => (
                    <label key={v} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 ${qForm.correctAnswer === v ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'}`}>
                      <input type="radio" checked={qForm.correctAnswer === v} onChange={() => setQForm({ ...qForm, correctAnswer: v })} />
                      {v}
                    </label>
                  ))}
                </div>
              </div>
            )}
            {qForm.type === 'short_answer' && (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Short answers are graded by the teacher on the integrity report page.</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setQForm(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save question
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
