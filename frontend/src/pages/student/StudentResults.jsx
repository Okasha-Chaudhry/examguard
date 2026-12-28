// Published results (proposal 6.6): score, grade, marks per topic, answer review and feedback
import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from 'chart.js';
import { useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { Badge, Card, Empty, ErrorBox, PageHeader, Spinner } from '../../components/ui';
import api from '../../lib/api';
import { formatDate, formatDuration, grade, percent, SUBMIT_REASONS } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const LETTERS = 'ABCDEFGHIJ';

export default function StudentResults() {
  const { data: results, loading, error, reload } = useLoad(() => api.get('/results/me'), []);
  const [selected, setSelected] = useState(0);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (results.length === 0) {
    return (
      <div>
        <PageHeader title="My results" />
        <Card>
          <Empty icon="chart" title="No published results yet" text="Your teacher publishes results after grading the short answers." />
        </Card>
      </div>
    );
  }

  const result = results[Math.min(selected, results.length - 1)];
  const pct = percent(result.totalScore, result.maxScore);
  const objectiveMax = result.answers.filter((a) => a.type !== 'short_answer').reduce((s, a) => s + a.maxMarks, 0);
  const manualMax = result.maxScore - objectiveMax;
  const minutes = result.submittedAt ? Math.round((new Date(result.submittedAt) - new Date(result.startedAt)) / 1000) : null;

  return (
    <div>
      <PageHeader title="My results" subtitle="Published results with answer review and teacher feedback" />

      <div className="mb-6 flex flex-wrap gap-2">
        {results.map((r, i) => (
          <button
            key={r.attemptId}
            onClick={() => setSelected(i)}
            className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
              i === selected ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="font-semibold">{r.exam}</div>
            <div className="text-xs text-slate-500">
              {r.totalScore}/{r.maxScore} · {r.course}
            </div>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card p-6 lg:col-span-2">
          <div className="text-xs font-semibold text-slate-500">{result.course}</div>
          <h2 className="text-2xl font-bold">{result.exam}: Results</h2>
          <div className="mt-1">
            <Badge color="green" dot>
              Published · {formatDate(result.publishedAt)}
            </Badge>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <ScoreBox value={`${result.totalScore}`} max={result.maxScore} label="Total score" />
            <ScoreBox value={`${result.objectiveScore}`} max={objectiveMax} label="Objective (auto)" />
            <ScoreBox value={`${result.manualScore}`} max={manualMax} label="Short answer" />
            <ScoreBox value={minutes !== null ? formatDuration(minutes) : '-'} label="Time taken" />
          </div>
          <p className="mt-4 text-xs text-slate-500">{SUBMIT_REASONS[result.submitReason]}</p>
        </div>
        <div className="flex flex-col items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 p-6 text-white shadow-sm">
          <div className="relative flex h-28 w-28 items-center justify-center rounded-full" style={{ background: `conic-gradient(white ${pct * 3.6}deg, rgba(255,255,255,.25) 0)` }}>
            <div className="flex h-22 w-22 flex-col items-center justify-center rounded-full bg-emerald-600">
              <span className="text-2xl font-extrabold">{Math.round(pct)}%</span>
              <span className="text-[10px] opacity-80">overall</span>
            </div>
          </div>
          <div className="mt-4 text-lg font-bold">Grade: {grade(pct)}</div>
          {result.classAverage !== null && (
            <div className="text-sm opacity-90">
              {pct > result.classAverage ? 'Above' : pct < result.classAverage ? 'Below' : 'At'} class average ({result.classAverage}%)
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Performance by topic">
          <div className="space-y-3">
            {result.topics.map((t) => {
              const p = percent(t.scored, t.max);
              return (
                <div key={t.topic}>
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold capitalize">{t.topic}</span>
                    <span className="text-slate-500">
                      {t.scored} / {t.max}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${p >= 70 ? 'bg-emerald-500' : p >= 50 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${p}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-6 h-52">
            <Bar
              data={{
                labels: result.topics.map((t) => t.topic),
                datasets: [{ label: 'Score %', data: result.topics.map((t) => percent(t.scored, t.max)), backgroundColor: '#6366f1', borderRadius: 6 }],
              }}
              options={{ maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 100 } } }}
            />
          </div>
        </Card>

        <Card title="Answer review" bodyClass="p-0">
          <ul className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto">
            {result.answers.map((a) => {
              const correct = a.type === 'short_answer' ? a.marks >= a.maxMarks : a.response === a.correctAnswer;
              const partial = a.type === 'short_answer' && a.marks > 0 && a.marks < a.maxMarks;
              return (
                <li key={a.questionId} className="px-5 py-4">
                  <div className="flex items-start gap-2">
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-bold text-white ${
                        correct ? 'bg-emerald-500' : partial ? 'bg-amber-500' : 'bg-red-500'
                      }`}
                    >
                      {correct ? '✓' : partial ? '~' : '✗'}
                    </span>
                    <div className="flex-1">
                      <div className="text-sm font-semibold">
                        Q{a.number} · {a.text}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {a.topic} · {a.marks}/{a.maxMarks} marks
                      </div>
                    </div>
                  </div>
                  {a.type === 'short_answer' ? (
                    <div className="mt-2 rounded-lg bg-slate-50 p-3 text-sm whitespace-pre-line text-slate-700">{a.response || <i>No answer</i>}</div>
                  ) : (
                    <div className="mt-2 space-y-1">
                      {a.options.map((opt, i) => {
                        const mine = opt === a.response;
                        const right = opt === a.correctAnswer;
                        if (!mine && !right) return null;
                        return (
                          <div
                            key={opt}
                            className={`flex justify-between rounded-md px-3 py-1.5 text-sm ${
                              right ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
                            }`}
                          >
                            <span>
                              <b>{LETTERS[i]}</b> {opt}
                            </span>
                            <span className="text-xs">{mine && right ? '✓ Your answer' : mine ? '✗ Your answer' : 'Correct'}</span>
                          </div>
                        );
                      })}
                      {!a.response && <div className="text-xs text-red-600">Not answered</div>}
                    </div>
                  )}
                  {a.feedback && (
                    <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900">
                      <b>Teacher feedback:</b> {a.feedback}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function ScoreBox({ value, max, label }) {
  return (
    <div>
      <div className="text-2xl font-bold text-indigo-700">
        {value}
        {max !== undefined && <span className="text-sm text-slate-400">/{max}</span>}
      </div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
