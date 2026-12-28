// Integrity report (proposal 6.4): risk score, violation timeline, snapshots, manual grading, exports
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Modal, Spinner, useConfirm, useToast, Icon } from '../../components/ui';
import api, { download, errorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, formatDuration, formatTime, SUBMIT_REASONS, VIOLATION_LABELS } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

const VIOLATION_ICONS = {
  tab_switch: 'shuffle', window_blur: 'window', fullscreen_exit: 'maximize', copy_paste: 'clipboard', right_click: 'pointer', devtools_shortcut: 'keyboard',
  camera_off: 'camera', long_disconnect: 'signal', blocked_app: 'ban', local_llm: 'bot', vm_detected: 'cpu', ai_in_editor: 'puzzle',
  second_screen: 'monitor', ai_website: 'globe', ai_extension: 'puzzle',
};
const RISK_STYLE = {
  low: 'from-emerald-500 to-emerald-700',
  medium: 'from-amber-500 to-orange-600',
  high: 'from-red-500 to-red-700',
};

export default function IntegrityReport() {
  const { attemptId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, setData, loading, error, reload } = useLoad(() => api.get(`/attempts/${attemptId}/report`), [attemptId]);
  const [grades, setGrades] = useState({});
  const [saving, setSaving] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [snapFilter, setSnapFilter] = useState('all');

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  const { exam, attempt, student, answers, violations, snapshots, riskLevel } = data;
  const answerOf = (qid) => answers.find((a) => a.questionId === qid);
  const shortQuestions = attempt.paper.filter((q) => q.type === 'short_answer');
  const pending = shortQuestions.filter((q) => answerOf(q.questionId)?.response && answerOf(q.questionId)?.awardedMarks == null).length;
  const duration = attempt.submittedAt ? (new Date(attempt.submittedAt) - new Date(attempt.startedAt)) / 1000 : null;
  const activeViolations = violations.filter((v) => !v.dismissed);

  async function reviewViolation(v, change) {
    try {
      const { data: res } = await api.patch(`/violations/${v.id}`, change);
      setData({
        ...data,
        violations: violations.map((x) => (x.id === v.id ? res.violation : x)),
        attempt: { ...attempt, riskScore: res.riskScore },
        riskLevel: res.riskLevel,
      });
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function flagSnapshot(s) {
    try {
      const { data: saved } = await api.patch(`/snapshots/${s.id}`, { flagged: !s.flagged });
      setData({ ...data, snapshots: snapshots.map((x) => (x.id === s.id ? saved : x)) });
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function overrideRisk(level) {
    try {
      const { data: res } = await api.patch(`/attempts/${attemptId}/risk`, { level });
      setData({ ...data, riskLevel: res.riskLevel });
      toast(`Risk level set to ${level}`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function saveGrades() {
    const list = shortQuestions
      .filter((q) => grades[q.questionId] !== undefined)
      .map((q) => {
        const g = grades[q.questionId];
        const old = answerOf(q.questionId);
        return { questionId: q.questionId, marks: Number(g.marks ?? old?.awardedMarks ?? 0), feedback: g.feedback ?? old?.feedback ?? '' };
      });
    if (!list.length) return toast('Change a mark or feedback first', 'warning');
    setSaving(true);
    try {
      const { data: res } = await api.patch(`/attempts/${attemptId}/grade`, { grades: list });
      toast(`Grades saved. Total: ${res.totalScore}${res.gradingComplete ? ' · grading complete' : ''}`);
      setGrades({});
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function publishExam() {
    if (!(await confirm('Publish the results of the whole exam? This works when every attempt is graded.', { title: 'Publish results', confirmText: 'Publish', danger: false }))) return;
    try {
      await api.post(`/exams/${exam.id}/publish-results`);
      toast('Results published');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function purge() {
    if (!(await confirm('Remove ALL violations of this attempt? The risk score goes back to 0.'))) return;
    try {
      await api.delete(`/attempts/${attemptId}/violations`);
      toast('Violations removed');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function resetAttempt() {
    if (!(await confirm('Delete this attempt completely so the student can start again? Answers, violations and snapshots are removed.'))) return;
    try {
      await api.delete(`/attempts/${attemptId}`);
      toast('Attempt reset');
      navigate(`/teacher/exams/${exam.id}/results`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  const shownSnaps = snapshots.filter((s) => snapFilter === 'all' || (snapFilter === 'flagged' ? s.flagged : s.source === snapFilter));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to={`/teacher/exams/${exam.id}/results`} className="text-sm font-semibold text-slate-500 hover:text-slate-800">
          ← {exam.title} results
        </Link>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => download(`/exams/${exam.id}/excel`, 'results.xlsx').catch((e) => toast(errorMessage(e), 'error'))}>
            <Icon name="sheet" className="h-4 w-4" /> Export Excel
          </Button>
          <Button variant="secondary" onClick={() => download(`/attempts/${attemptId}/pdf`, `integrity-report-${student.rollNo || attemptId}.pdf`).catch((e) => toast(errorMessage(e), 'error'))}>
            <Icon name="download" className="h-4 w-4" /> Export PDF
          </Button>
          {user.role === 'admin' && (
            <>
              <Button variant="secondary" onClick={purge}>
                Purge violations
              </Button>
              <Button variant="danger" onClick={resetAttempt}>
                Reset attempt
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="card flex flex-wrap items-center justify-between gap-6 p-6">
          <div className="flex items-center gap-4">
            <Avatar name={student.name} color="bg-red-600" />
            <div>
              <div className="text-xl font-bold">{student.name}</div>
              <div className="text-sm text-slate-500">
                Roll {student.rollNo} · {exam.title} · {attempt.status === 'submitted' ? SUBMIT_REASONS[attempt.submitReason] : 'still running'}
              </div>
              <div className="text-xs text-slate-400">
                Started {formatDate(attempt.startedAt)} · {attempt.client || 'browser'}
              </div>
            </div>
          </div>
          <div className="flex gap-8 text-center">
            <div>
              <div className="text-2xl font-bold">
                {attempt.totalScore}/{attempt.maxScore}
              </div>
              <div className="text-xs text-slate-500">Score</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-red-600">{activeViolations.length}</div>
              <div className="text-xs text-slate-500">Violations</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{duration ? formatDuration(duration) : '-'}</div>
              <div className="text-xs text-slate-500">Duration</div>
            </div>
          </div>
        </div>
        <div className={`rounded-xl bg-gradient-to-br p-5 text-white shadow-sm ${RISK_STYLE[riskLevel]}`}>
          <div className="text-xs font-bold uppercase tracking-wider opacity-80">Risk score</div>
          <div className="text-5xl font-extrabold">{Math.round(attempt.riskScore * 10) / 10}</div>
          <div className="mt-1 inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold capitalize">{riskLevel} risk</div>
          <p className="mt-2 text-xs opacity-90">Weighted sum of violations. Flagged for manual review; marks are not changed automatically.</p>
          <select className="mt-3 w-full rounded-lg border-0 bg-white/20 px-2 py-1.5 text-sm text-white" value={riskLevel} onChange={(e) => overrideRisk(e.target.value)}>
            <option className="text-slate-900" value="low">Set level: Low</option>
            <option className="text-slate-900" value="medium">Set level: Medium</option>
            <option className="text-slate-900" value="high">Set level: High</option>
          </select>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Violation timeline" actions={<Badge color="red">{violations.length} events</Badge>} bodyClass="p-0">
          {violations.length === 0 ? (
            <Empty icon="checkCircle" title="No violations" text="This attempt was clean." />
          ) : (
            <ul className="max-h-[520px] divide-y divide-slate-100 overflow-y-auto">
              {violations.map((v) => (
                <li key={v.id} className={`flex items-start gap-3 px-5 py-3 ${v.dismissed ? 'opacity-50' : ''}`}>
                  <span className="w-16 shrink-0 font-mono text-xs text-slate-500">{formatTime(v.occurredAt)}</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"><Icon name={VIOLATION_ICONS[v.type] || 'alert'} className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className={`text-sm font-semibold ${v.dismissed ? 'line-through' : ''}`}>{VIOLATION_LABELS[v.type] || v.type}</div>
                    <div className="text-xs text-slate-500">
                      {v.detail}
                      {v.questionNo ? ` · during Q${v.questionNo}` : ''}
                    </div>
                    <div className="mt-1 flex gap-1">
                      {!v.reviewed && (
                        <button className="text-xs font-semibold text-indigo-600 hover:underline" onClick={() => reviewViolation(v, { reviewed: true })}>
                          Mark reviewed
                        </button>
                      )}
                      {v.reviewed && !v.dismissed && <span className="text-xs text-emerald-600">Reviewed</span>}
                      <span className="text-xs text-slate-300">·</span>
                      <button className="text-xs font-semibold text-slate-500 hover:underline" onClick={() => reviewViolation(v, { dismissed: !v.dismissed })}>
                        {v.dismissed ? 'Restore' : 'Dismiss (false flag)'}
                      </button>
                    </div>
                  </div>
                  <Badge color={v.weight >= 3 ? 'red' : v.weight >= 2 ? 'amber' : 'gray'}>+{v.weight}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Webcam snapshots"
          actions={
            <>
              {['all', 'interval', 'violation', 'flagged'].map((f) => (
                <button key={f} className={`rounded px-2 py-0.5 text-xs font-semibold capitalize ${snapFilter === f ? 'bg-indigo-100 text-indigo-700' : 'text-slate-500'}`} onClick={() => setSnapFilter(f)}>
                  {f}
                </button>
              ))}
              <Badge color="blue">{snapshots.length} captured</Badge>
            </>
          }
        >
          {shownSnaps.length === 0 ? (
            <Empty icon="camera" title="No snapshots" />
          ) : (
            <div className="grid max-h-[480px] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
              {shownSnaps.map((s) => (
                <div key={s.id} className={`overflow-hidden rounded-lg border ${s.flagged ? 'border-red-400 ring-2 ring-red-200' : 'border-slate-200'}`}>
                  <div className="relative">
                    <img src={s.imageUrl} alt="" className="aspect-[4/3] w-full cursor-zoom-in object-cover" onClick={() => setZoom(s)} />
                    <span className={`absolute right-1 top-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${s.source === 'violation' ? 'bg-red-600' : 'bg-slate-800/80'}`}>
                      {s.source}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-2 py-1 text-xs">
                    <span className="font-mono text-slate-500">{formatTime(s.capturedAt)}</span>
                    <button className={`font-semibold ${s.flagged ? 'text-red-600' : 'text-slate-400 hover:text-red-600'}`} onClick={() => flagSnapshot(s)}>
                      {s.flagged ? 'Flagged' : 'Flag'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card
        className="mt-6"
        title="Answers & manual grading"
        actions={
          <>
            {pending > 0 && <Badge color="amber">{pending} pending</Badge>}
            {shortQuestions.length > 0 && attempt.status === 'submitted' && (
              <Button size="sm" onClick={saveGrades} loading={saving}>
                Save grades
              </Button>
            )}
          </>
        }
        bodyClass="p-0"
      >
        <ul className="divide-y divide-slate-100">
          {attempt.paper.map((q, i) => {
            const a = answerOf(q.questionId);
            const g = grades[q.questionId] || {};
            const correct = q.type !== 'short_answer' && a?.response === q.correctAnswer;
            return (
              <li key={q.questionId} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-sm font-semibold">
                    Q{i + 1} · {q.text} <span className="font-normal text-slate-400">({q.marks} marks · {q.topic})</span>
                  </div>
                  {q.type !== 'short_answer' && (
                    <Badge color={correct ? 'green' : 'red'}>
                      {correct ? '✓' : '✗'} {a?.awardedMarks ?? 0}/{q.marks}
                    </Badge>
                  )}
                </div>
                {q.type === 'short_answer' ? (
                  <>
                    <div className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{a?.response || <i className="text-slate-400">No answer</i>}</div>
                    {attempt.status === 'submitted' && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">Award marks:</span>
                        <input
                          className="input w-20 py-1"
                          type="number"
                          min={0}
                          max={q.marks}
                          step={0.5}
                          value={g.marks ?? a?.awardedMarks ?? ''}
                          onChange={(e) => setGrades({ ...grades, [q.questionId]: { ...g, marks: e.target.value } })}
                        />
                        <span className="text-sm text-slate-500">/ {q.marks}</span>
                        <input
                          className="input min-w-60 flex-1 py-1"
                          placeholder="Feedback for the student (optional)"
                          value={g.feedback ?? a?.feedback ?? ''}
                          onChange={(e) => setGrades({ ...grades, [q.questionId]: { ...g, feedback: e.target.value } })}
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <div className="mt-1 text-sm">
                    <span className="text-slate-500">Answer: </span>
                    <span className={correct ? 'text-emerald-700' : 'text-red-600'}>{a?.response || 'Not answered'}</span>
                    {!correct && (
                      <>
                        <span className="text-slate-500"> · Correct: </span>
                        <span className="text-emerald-700">{q.correctAnswer}</span>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="card mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <span className="text-sm">
          <b>Objective score auto-graded: {attempt.objectiveScore}.</b>{' '}
          {exam.resultsPublished ? 'Results of this exam are published.' : 'Once all short answers are graded, publish to release results and feedback.'}
        </span>
        {!exam.resultsPublished && (
          <Button onClick={publishExam} disabled={pending > 0 || attempt.status !== 'submitted'}>
            Publish results →
          </Button>
        )}
      </div>

      <Modal open={!!zoom} title={zoom ? `Snapshot · ${formatTime(zoom.capturedAt)} · ${zoom.source}` : ''} onClose={() => setZoom(null)}>
        {zoom && <img src={zoom.imageUrl} alt="" className="w-full rounded-lg" />}
      </Modal>
    </div>
  );
}
