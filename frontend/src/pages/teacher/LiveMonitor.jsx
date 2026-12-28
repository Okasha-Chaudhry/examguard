// Teacher live monitor (proposal 6.3): real-time grid of every student over Socket.io
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, RiskBadge, Spinner, Stat, useConfirm, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { CLIENT_LABELS, formatDuration, formatTime, VIOLATION_LABELS } from '../../lib/format';
import { connectSocket } from '../../lib/socket';
import { questionCount } from './shared';

const AVATAR_COLORS = ['bg-indigo-600', 'bg-red-600', 'bg-violet-600', 'bg-emerald-600', 'bg-cyan-600', 'bg-amber-600', 'bg-pink-600'];

function statusOf(s) {
  if (s.status === 'submitted') return { label: 'Submitted', color: 'blue' };
  if (s.status === 'blocked') return { label: 'Paused', color: 'purple' };
  if (s.online) return { label: 'Active', color: 'green' };
  return { label: 'Disconnected', color: 'amber' };
}

export default function LiveMonitor() {
  const { examId } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const [monitor, setMonitor] = useState(null);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [snapshots, setSnapshots] = useState({});
  const [feed, setFeed] = useState([]);
  const [connected, setConnected] = useState(false);
  const [blockFor, setBlockFor] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [zoom, setZoom] = useState(null);
  const namesRef = useRef({});

  async function load() {
    try {
      const { data } = await api.get(`/exams/${examId}/monitor`);
      setMonitor(data);
      data.students.forEach((s) => (namesRef.current[s.attemptId] = s.student.name));
      setSnapshots((old) => {
        const next = { ...old };
        data.students.forEach((s) => {
          if (s.latestSnapshot && !next[s.attemptId]) next[s.attemptId] = s.latestSnapshot;
        });
        return next;
      });
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function updateRow(attemptId, change) {
    setMonitor((m) => {
      if (!m) return m;
      if (!m.students.some((s) => s.attemptId === attemptId)) {
        load(); // a new student started
        return m;
      }
      return { ...m, students: m.students.map((s) => (s.attemptId === attemptId ? { ...s, ...change } : s)) };
    });
  }

  function addFeed(item) {
    setFeed((f) => [{ ...item, at: Date.now(), key: Math.random() }, ...f].slice(0, 50));
  }

  useEffect(() => {
    load();
    api.get('/exams').then(({ data }) => {
      const exam = data.find((e) => String(e.id) === String(examId));
      if (exam) setTotalQuestions(questionCount(exam));
    });

    const socket = connectSocket();
    socket.on('connect', () => {
      setConnected(true);
      socket.emit('monitor:join', Number(examId), (answer) => {
        if (!answer?.ok) setError(answer?.message || 'Could not join the live monitor');
      });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('attempt:status', ({ attemptId, status, reason: why }) => {
      const name = namesRef.current[attemptId] || `Attempt ${attemptId}`;
      if (status === 'active') updateRow(attemptId, { status: 'in_progress', online: true, blockReason: null });
      if (status === 'online') updateRow(attemptId, { online: true });
      if (status === 'disconnected') {
        updateRow(attemptId, { online: false });
        addFeed({ attemptId, text: `${name} disconnected`, color: 'amber' });
      }
      if (status === 'blocked') updateRow(attemptId, { status: 'blocked', blockReason: why });
      if (status === 'submitted') {
        updateRow(attemptId, { status: 'submitted', online: false });
        addFeed({ attemptId, text: `${name} submitted${why && why !== 'manual' ? ` (${why.replace('_', ' ')})` : ''}`, color: 'blue' });
      }
      if (status === 'reset') load();
    });
    socket.on('attempt:progress', ({ attemptId, currentQuestion }) => updateRow(attemptId, { currentQuestion }));
    socket.on('violation', (v) => {
      updateRow(v.attemptId, { violationCount: v.violationCount, riskScore: v.riskScore, riskLevel: v.riskLevel });
      const name = namesRef.current[v.attemptId] || `Attempt ${v.attemptId}`;
      addFeed({ attemptId: v.attemptId, text: `${name}: ${VIOLATION_LABELS[v.type] || v.type}${v.detail ? ` · ${v.detail}` : ''}`, color: 'red' });
    });
    socket.on('snapshot', ({ attemptId, imageUrl }) => setSnapshots((s) => ({ ...s, [attemptId]: imageUrl })));

    const refresh = setInterval(load, 20000); // online / offline also changes without events
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      socket.disconnect();
      clearInterval(refresh);
      clearInterval(clock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId]);

  async function block() {
    setBusy(blockFor.attemptId);
    try {
      await api.post(`/attempts/${blockFor.attemptId}/block`, { reason });
      updateRow(blockFor.attemptId, { status: 'blocked', blockReason: reason });
      toast(`${blockFor.student.name}'s exam is paused`);
      setBlockFor(null);
      setReason('');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function resume(s) {
    setBusy(s.attemptId);
    try {
      const { data } = await api.post(`/attempts/${s.attemptId}/resume`);
      updateRow(s.attemptId, { status: 'in_progress', blockReason: null, endsAt: data.endsAt });
      toast(`${s.student.name} can continue`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function forceSubmit(s) {
    if (!(await confirm(`Submit ${s.student.name}'s exam now? Their saved answers are graded.`))) return;
    setBusy(s.attemptId);
    try {
      await api.post(`/attempts/${s.attemptId}/force-submit`);
      updateRow(s.attemptId, { status: 'submitted', online: false });
      toast('Exam submitted');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  if (!monitor) return error ? <ErrorBox message={error} onRetry={load} /> : <Spinner />;

  const students = monitor.students;
  const counts = {
    active: students.filter((s) => s.status === 'in_progress' && s.online).length,
    submitted: students.filter((s) => s.status === 'submitted').length,
    disconnected: students.filter((s) => s.status !== 'submitted' && !s.online).length,
    flagged: students.filter((s) => s.riskLevel === 'high').length,
  };
  const shown = students.filter((s) => {
    if (filter === 'active') return s.status !== 'submitted';
    if (filter === 'flagged') return s.riskLevel !== 'low';
    if (filter === 'submitted') return s.status === 'submitted';
    return true;
  });
  const closesIn = Math.max(0, Math.round((new Date(monitor.closesAt) - now) / 1000));
  const isLive = now >= new Date(monitor.opensAt) && closesIn > 0;

  return (
    <div>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            Live Monitor
            {isLive ? (
              <Badge color="red" dot>
                LIVE
              </Badge>
            ) : (
              <Badge>{closesIn > 0 ? 'Not open yet' : 'Closed'}</Badge>
            )}
          </span>
        }
        subtitle={`${monitor.exam} · ${students.length} students · ${closesIn > 0 ? `closes in ${formatDuration(closesIn)}` : 'closed'} · violation limit ${monitor.maxViolations} · ${CLIENT_LABELS[monitor.requiredClient]}`}
        actions={
          <>
            <span className={`text-xs font-semibold ${connected ? 'text-emerald-600' : 'text-red-600'}`}>{connected ? '● Live connection' : '○ Reconnecting...'}</span>
            <Link to={`/teacher/exams/${examId}/attendance`}>
              <Button variant="secondary" size="sm">
                Attendance
              </Button>
            </Link>
            <Link to={`/teacher/exams/${examId}/results`}>
              <Button variant="secondary" size="sm">
                Results
              </Button>
            </Link>
          </>
        }
      />
      {error && (
        <div className="mb-4">
          <ErrorBox message={error} />
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon="activity" tone="green" label="Active now" value={counts.active} hint="taking the exam" />
        <Stat icon="checkCircle" tone="green" label="Submitted" value={counts.submitted} hint="auto-graded" />
        <Stat icon="plug" tone="amber" label="Disconnected" value={counts.disconnected} hint="resume window open" color="text-amber-600" />
        <Stat icon="alert" tone="red" label="High-risk flags" value={counts.flagged} hint="need review" color="text-red-600" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <Card
          title="Students · real-time"
          actions={['all', 'active', 'flagged', 'submitted'].map((f) => (
            <Button key={f} size="sm" variant={filter === f ? 'primary' : 'secondary'} className="capitalize" onClick={() => setFilter(f)}>
              {f}
            </Button>
          ))}
          bodyClass="p-0"
        >
          {shown.length === 0 ? (
            <Empty icon="eye" title="No students here yet" text="Rows appear as soon as a student starts the exam." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-head">Student</th>
                    <th className="table-head">Status</th>
                    <th className="table-head">Question</th>
                    <th className="table-head">Violations</th>
                    <th className="table-head">Risk score</th>
                    <th className="table-head">Webcam</th>
                    <th className="table-head text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((s, i) => {
                    const st = statusOf(s);
                    return (
                      <tr key={s.attemptId} className={s.riskLevel === 'high' ? 'bg-red-50/50' : ''}>
                        <td className="table-cell">
                          <div className="flex items-center gap-3">
                            <Avatar name={s.student.name} color={AVATAR_COLORS[i % AVATAR_COLORS.length]} />
                            <div>
                              <div className="font-semibold">{s.student.name}</div>
                              <div className="text-xs text-slate-500">
                                {s.student.rollNo} · {s.client || 'browser'}
                                {monitor.attendanceRequired && (s.markedPresent ? ' · present' : ' · not marked')}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="table-cell">
                          <Badge color={st.color} dot>
                            {st.label}
                          </Badge>
                          {s.blockReason && <div className="mt-1 max-w-40 truncate text-xs text-slate-500">{s.blockReason}</div>}
                        </td>
                        <td className="table-cell font-mono text-sm">
                          {s.currentQuestion + 1}
                          {totalQuestions ? ` / ${totalQuestions}` : ''}
                        </td>
                        <td className={`table-cell text-lg font-bold ${s.violationCount >= monitor.maxViolations - 2 ? 'text-red-600' : s.violationCount ? 'text-amber-600' : 'text-emerald-600'}`}>
                          {s.violationCount}
                        </td>
                        <td className="table-cell">
                          <RiskBadge level={s.riskLevel} score={s.riskScore} />
                        </td>
                        <td className="table-cell">
                          {snapshots[s.attemptId] ? (
                            <img src={snapshots[s.attemptId]} alt="" className="h-10 w-14 cursor-zoom-in rounded object-cover" onClick={() => setZoom(snapshots[s.attemptId])} />
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </td>
                        <td className="table-cell">
                          <div className="flex justify-end gap-1">
                            {s.status === 'in_progress' && (
                              <Button size="sm" variant="warning" onClick={() => setBlockFor(s)} loading={busy === s.attemptId}>
                                Pause
                              </Button>
                            )}
                            {s.status === 'blocked' && (
                              <Button size="sm" variant="success" onClick={() => resume(s)} loading={busy === s.attemptId}>
                                Resume
                              </Button>
                            )}
                            {s.status !== 'submitted' && (
                              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => forceSubmit(s)}>
                                Submit
                              </Button>
                            )}
                            <Link to={`/teacher/attempts/${s.attemptId}`}>
                              <Button size="sm" variant="ghost">
                                View →
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Live events" bodyClass="p-0">
          {feed.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-slate-500">Violations and submissions appear here the moment they happen.</p>
          ) : (
            <ul className="max-h-[600px] divide-y divide-slate-100 overflow-y-auto">
              {feed.map((f) => (
                <li key={f.key} className="px-4 py-2.5 text-sm">
                  <div className={`font-medium ${f.color === 'red' ? 'text-red-700' : f.color === 'amber' ? 'text-amber-700' : 'text-indigo-700'}`}>{f.text}</div>
                  <div className="text-xs text-slate-400">{formatTime(f.at)}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal
        open={!!blockFor}
        title={`Pause ${blockFor?.student.name}'s exam`}
        onClose={() => setBlockFor(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setBlockFor(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={block} loading={busy === blockFor?.attemptId}>
              Pause exam
            </Button>
          </>
        }
      >
        <Field label="Reason shown to the student" hint="The timer stops. The student gets the lost time back when you resume.">
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Please come to the teacher's desk" />
        </Field>
      </Modal>

      <Modal open={!!zoom} title="Latest webcam snapshot" onClose={() => setZoom(null)}>
        {zoom && <img src={zoom} alt="" className="w-full rounded-lg" />}
      </Modal>
    </div>
  );
}
