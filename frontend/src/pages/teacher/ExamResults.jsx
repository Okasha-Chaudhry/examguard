// Results of one exam: statistics, charts, grading status, Excel export, publish / withdraw, plagiarism
import { ArcElement, BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from 'chart.js';
import { useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, RiskBadge, Spinner, Stat, Tabs, useConfirm, useToast, Icon } from '../../components/ui';
import api, { download, errorMessage } from '../../lib/api';
import { formatDate, percent, SUBMIT_REASONS } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

export default function ExamResults() {
  const { examId } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useLoad(() => api.get(`/exams/${examId}/results`), [examId]);
  const [tab, setTab] = useState('attempts');
  const [busy, setBusy] = useState('');
  const [plagiarism, setPlagiarism] = useState(null);
  const [threshold, setThreshold] = useState(50);

  async function publish() {
    if (!(await confirm('Publish results? Students will see their marks, the correct answers and your feedback, and get an email.', { title: 'Publish results', confirmText: 'Publish', danger: false }))) return;
    setBusy('publish');
    try {
      await api.post(`/exams/${examId}/publish-results`);
      toast('Results published');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  }

  async function withdraw() {
    if (!(await confirm('Withdraw the results? Students will stop seeing them until you publish again.'))) return;
    setBusy('withdraw');
    try {
      await api.post(`/exams/${examId}/withdraw-results`);
      toast('Results withdrawn');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  }

  async function runPlagiarism() {
    setBusy('plagiarism');
    try {
      const { data: result } = await api.get(`/exams/${examId}/plagiarism`, { params: { threshold } });
      setPlagiarism(result);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  }

  async function excel() {
    try {
      await download(`/exams/${examId}/excel`, `results-${examId}.xlsx`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const { exam, stats, topics, attempts } = data;
  const submitted = attempts.filter((a) => a.status === 'submitted');

  // Score distribution in 10% buckets
  const buckets = Array(10).fill(0);
  submitted.forEach((a) => buckets[Math.min(9, Math.floor(percent(a.totalScore, a.maxScore) / 10))]++);
  const risk = ['low', 'medium', 'high'].map((l) => attempts.filter((a) => a.riskLevel === l).length);

  return (
    <div>
      <PageHeader
        title={`${exam.title}: Results`}
        subtitle={`${formatDate(exam.opensAt)} → ${formatDate(exam.closesAt)}`}
        actions={
          <>
            <Link to={`/teacher/exams/${examId}/monitor`}>
              <Button variant="secondary"><Icon name="radio" className="h-4 w-4" /> Monitor</Button>
            </Link>
            <Button variant="secondary" onClick={excel}>
              <Icon name="sheet" className="h-4 w-4" /> Export Excel
            </Button>
            {exam.resultsPublished ? (
              <Button variant="warning" onClick={withdraw} loading={busy === 'withdraw'}>
                Withdraw results
              </Button>
            ) : (
              <Button onClick={publish} loading={busy === 'publish'} disabled={!stats.submitted}>
                Publish results →
              </Button>
            )}
          </>
        }
      >
        <div className="mt-2">
          {exam.resultsPublished ? <Badge color="green" dot>Published {formatDate(exam.resultsPublishedAt)}</Badge> : <Badge>Not published</Badge>}
        </div>
      </PageHeader>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat icon="users" tone="sky" label="Attempts" value={stats.attempts} hint={`${stats.submitted} submitted`} />
        <Stat icon="pen" tone="amber" label="To grade" value={stats.pendingGrading} hint="short answers" color={stats.pendingGrading ? 'text-amber-600' : 'text-slate-900'} />
        <Stat icon="trend" tone="sky" label="Average" value={`${stats.averagePercent}%`} />
        <Stat icon="trophy" tone="amber" label="High / low" value={`${stats.highestPercent}/${stats.lowestPercent}`} hint="percent" />
        <Stat icon="alert" tone="red" label="High risk" value={stats.highRisk} color="text-red-600" />
      </div>
      {stats.pendingGrading > 0 && !exam.resultsPublished && (
        <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {stats.pendingGrading} attempt(s) still have short answers to grade. Open each one and give marks before publishing.
        </div>
      )}

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { key: 'attempts', label: 'Attempts' },
          { key: 'charts', label: 'Analytics' },
          { key: 'plagiarism', label: 'Plagiarism check' },
        ]}
      />

      {tab === 'attempts' && (
        <Card bodyClass="p-0">
          {attempts.length === 0 ? (
            <Empty icon="exam" title="Nobody has started this exam yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-head">Student</th>
                    <th className="table-head">Status</th>
                    <th className="table-head">Objective</th>
                    <th className="table-head">Short ans.</th>
                    <th className="table-head">Total</th>
                    <th className="table-head">Violations</th>
                    <th className="table-head">Risk</th>
                    <th className="table-head" />
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((a) => (
                    <tr key={a.attemptId}>
                      <td className="table-cell">
                        <div className="font-semibold">{a.student.name}</div>
                        <div className="text-xs text-slate-500">{a.student.rollNo}</div>
                      </td>
                      <td className="table-cell">
                        {a.status === 'submitted' ? (
                          <div>
                            <Badge color="blue">Submitted</Badge>
                            <div className="mt-0.5 text-xs text-slate-500">{SUBMIT_REASONS[a.submitReason]}</div>
                          </div>
                        ) : (
                          <Badge color="amber">{a.status === 'blocked' ? 'Paused' : 'In progress'}</Badge>
                        )}
                      </td>
                      <td className="table-cell">{a.objectiveScore}</td>
                      <td className="table-cell">{a.gradingComplete ? a.manualScore : <Badge color="amber">To grade</Badge>}</td>
                      <td className="table-cell font-bold">
                        {a.totalScore} / {a.maxScore}
                        <span className="ml-1 text-xs font-normal text-slate-500">({percent(a.totalScore, a.maxScore)}%)</span>
                      </td>
                      <td className="table-cell">{a.violationCount}</td>
                      <td className="table-cell">
                        <RiskBadge level={a.riskLevel} score={a.riskScore} />
                      </td>
                      <td className="table-cell text-right">
                        <Link to={`/teacher/attempts/${a.attemptId}`}>
                          <Button size="sm" variant={a.gradingComplete ? 'secondary' : 'primary'}>
                            {a.gradingComplete ? 'Report' : 'Grade'} →
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'charts' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Score distribution">
            <div className="h-64">
              <Bar
                data={{
                  labels: buckets.map((_, i) => `${i * 10}-${i * 10 + 9}%`),
                  datasets: [{ label: 'Students', data: buckets, backgroundColor: '#6366f1', borderRadius: 6 }],
                }}
                options={{ maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }}
              />
            </div>
          </Card>
          <Card title="Class performance by topic">
            <div className="h-64">
              <Bar
                data={{
                  labels: topics.map((t) => t.topic),
                  datasets: [{ label: 'Average %', data: topics.map((t) => percent(t.scored, t.max)), backgroundColor: '#10b981', borderRadius: 6 }],
                }}
                options={{ maintainAspectRatio: false, indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { min: 0, max: 100 } } }}
              />
            </div>
          </Card>
          <Card title="Risk levels">
            <div className="mx-auto h-64 max-w-xs">
              <Doughnut
                data={{ labels: ['Low', 'Medium', 'High'], datasets: [{ data: risk, backgroundColor: ['#10b981', '#f59e0b', '#ef4444'] }] }}
                options={{ maintainAspectRatio: false }}
              />
            </div>
          </Card>
          <Card title="Topic table" bodyClass="p-0">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-head">Topic</th>
                  <th className="table-head">Marks scored</th>
                  <th className="table-head">Average</th>
                </tr>
              </thead>
              <tbody>
                {topics.map((t) => (
                  <tr key={t.topic}>
                    <td className="table-cell font-semibold capitalize">{t.topic}</td>
                    <td className="table-cell">
                      {t.scored} / {t.max}
                    </td>
                    <td className="table-cell">{percent(t.scored, t.max)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'plagiarism' && (
        <Card
          title="Similar short answers between students"
          actions={
            <>
              <span className="text-xs text-slate-500">Threshold</span>
              <input className="input w-20 py-1" type="number" min={10} max={100} value={threshold} onChange={(e) => setThreshold(e.target.value)} />
              <span className="text-xs text-slate-500">%</span>
              <Button size="sm" onClick={runPlagiarism} loading={busy === 'plagiarism'}>
                Run check
              </Button>
            </>
          }
        >
          {!plagiarism ? (
            <p className="text-sm text-slate-500">Compares every pair of short answers to the same question and shows the copied passage as evidence.</p>
          ) : plagiarism.questions.length === 0 ? (
            <Empty icon="checkCircle" title="No similar answers found" text={`${plagiarism.shortAnswerQuestions} short-answer question(s) checked at ${plagiarism.threshold}%.`} />
          ) : (
            <div className="space-y-6">
              <p className="text-sm text-slate-600">{plagiarism.studentsFlagged} student(s) flagged.</p>
              {plagiarism.questions.map((q) => (
                <div key={q.questionId}>
                  <h4 className="font-semibold">{q.question}</h4>
                  <div className="mt-2 space-y-2">
                    {q.pairs.map((p, i) => (
                      <PairRow key={i} pair={p} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

export function PairRow({ pair }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-semibold">
          {pair.studentA.name} ({pair.studentA.rollNo}) ↔ {pair.studentB.name} ({pair.studentB.rollNo})
        </span>
        <span className="flex gap-2">
          <Badge color="red">{pair.similarity}% similar</Badge>
          <Badge color="amber">{pair.overlap}% overlap</Badge>
        </span>
      </div>
      {pair.matchedText && <p className="mt-2 rounded bg-white p-2 text-sm italic text-slate-600">"{pair.matchedText}"</p>}
    </div>
  );
}
