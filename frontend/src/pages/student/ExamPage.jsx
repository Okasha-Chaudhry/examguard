// The exam-taking screen (proposal 6.2). The browser reports, the server decides:
// the timer, the paper, the marks and the violation weights all come from the server.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, Modal, Icon } from '../../components/ui';
import api, { errorMessage, getToken, SERVER_URL } from '../../lib/api';
import ExamGuardClient from '../../lib/examguard-client';
import { CLIENT_LABELS, formatDuration, SUBMIT_REASONS, VIOLATION_LABELS } from '../../lib/format';
import { connectSocket } from '../../lib/socket';

const AUTOSAVE_MS = 5000;
const HEARTBEAT_MS = 10000;
const SNAPSHOT_MS = 45000; // proposal: a photo every 30-60 seconds
const LETTERS = 'ABCDEFGHIJ';

const FINISH_TEXT = {
  ...SUBMIT_REASONS,
  manual: 'Your exam was submitted successfully.',
  time_expired: 'Time is over. Your answers were submitted automatically.',
  violation_limit: 'You reached the violation limit, so your exam was submitted automatically.',
  teacher: 'Your teacher submitted your exam.',
  exam_closed: 'The exam window closed and your exam was submitted.',
  reset: 'Your attempt was reset by the admin. You can start the exam again.',
};

export default function ExamPage() {
  const { examId } = useParams();

  const [phase, setPhase] = useState('loading'); // loading | precheck | running | paused | finished | error
  const [exam, setExam] = useState(null);
  const [paper, setPaper] = useState(null);
  const [answers, setAnswers] = useState({});
  const [current, setCurrent] = useState(0);
  const [flags, setFlags] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [savedAt, setSavedAt] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [violationCount, setViolationCount] = useState(0);
  const [warning, setWarning] = useState(null);
  const [blockReason, setBlockReason] = useState('');
  const [finishReason, setFinishReason] = useState('');
  const [error, setError] = useState('');
  const [client, setClient] = useState('browser');
  const [problems, setProblems] = useState([]);
  const [camera, setCamera] = useState('off'); // off | on | denied
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [now, setNow] = useState(Date.now());

  // Refs: the latest values for timers and event listeners
  const phaseRef = useRef(phase);
  const answersRef = useRef(answers);
  const currentRef = useRef(current);
  const attemptRef = useRef(null);
  const rulesRef = useRef({});
  const endAtRef = useRef(0);
  const streamRef = useRef(null);
  const videoRef = useRef(null);
  const socketRef = useRef(null);
  const lastViolationRef = useRef({});
  phaseRef.current = phase;
  answersRef.current = answers;
  currentRef.current = current;

  // ---------- Load the exam and check the computer ----------
  useEffect(() => {
    let cancelled = false;
    let offPrecheck = null;
    (async () => {
      try {
        const { data } = await api.get('/exams');
        const found = data.find((e) => String(e.id) === String(examId));
        if (!found) throw new Error('Exam not found, or you are not in this course');
        if (cancelled) return;
        setExam(found);
        rulesRef.current = found;
        if (found.attemptStatus === 'submitted') {
          setFinishReason('manual');
          setPhase('finished');
          return;
        }
        setPhase('precheck');
        offPrecheck = ExamGuardClient.onPrecheck((list) => setProblems(list || []));
        const kind = await ExamGuardClient.detect();
        if (!cancelled) setClient(kind);
      } catch (err) {
        if (!cancelled) {
          setError(errorMessage(err));
          setPhase('error');
        }
      }
    })();
    return () => {
      cancelled = true;
      if (offPrecheck) offPrecheck();
    };
  }, [examId]);

  // The <video> element changes between screens: give it the stream again
  useEffect(() => {
    if (videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  });

  // ---------- Ending the exam ----------
  const finish = useCallback((reason) => {
    if (phaseRef.current === 'finished') return;
    phaseRef.current = 'finished';
    ExamGuardClient.endExam();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    socketRef.current?.disconnect();
    socketRef.current = null;
    setFinishReason(reason);
    setConfirmOpen(false);
    setPhase('finished');
  }, []);

  // Clean up when leaving the page
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      socketRef.current?.disconnect();
      if (attemptRef.current && phaseRef.current !== 'finished') ExamGuardClient.endExam();
    };
  }, []);

  // Turn an API error into the right screen
  const handleExamError = useCallback(
    (err) => {
      const status = err?.response?.status;
      const message = errorMessage(err);
      if (status === 423) {
        setBlockReason(message);
        setPhase('paused');
      } else if (status === 409) {
        finish(/time/i.test(message) ? 'time_expired' : 'manual');
      } else if (status === 403) {
        setSaveError(message);
      } else if (!err?.response) {
        setSaveError('No internet connection. Your answers are kept and will be saved when you are back online.');
      } else {
        setSaveError(message);
      }
    },
    [finish],
  );

  // ---------- Webcam ----------
  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCamera('on');
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        setCamera('off');
        reportViolation('camera_off', 'The webcam stream stopped');
      });
      return true;
    } catch {
      setCamera('denied');
      return false;
    }
  }

  const takeSnapshot = useCallback(async (violationId) => {
    const video = videoRef.current;
    if (!streamRef.current || !video || !video.videoWidth || !attemptRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = Math.round((320 * video.videoHeight) / video.videoWidth);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    try {
      await api.post(`/attempts/${attemptRef.current}/snapshots`, { image: canvas.toDataURL('image/jpeg', 0.6), violationId });
    } catch {
      // a missed snapshot is not a problem for the student
    }
  }, []);

  // ---------- Violations ----------
  const reportViolation = useCallback(
    async (type, detail) => {
      if (phaseRef.current !== 'running' || !attemptRef.current) return;
      // The same event twice within 3 seconds is one event (e.g. blur + visibilitychange)
      const last = lastViolationRef.current[type] || 0;
      if (Date.now() - last < 3000) return;
      lastViolationRef.current[type] = Date.now();
      try {
        const { data } = await api.post('/violation', { attemptId: attemptRef.current, type, detail });
        setViolationCount(data.violationCount);
        setWarning({ type, count: data.violationCount, at: Date.now() });
        if (data.autoSubmitted) finish('violation_limit');
        else takeSnapshot(data.violationId);
      } catch (err) {
        handleExamError(err);
      }
    },
    [finish, handleExamError, takeSnapshot],
  );

  // ---------- Saving ----------
  const saveNow = useCallback(async () => {
    if (phaseRef.current !== 'running' || !attemptRef.current) return false;
    const list = Object.entries(answersRef.current).map(([questionId, response]) => ({ questionId: Number(questionId), response }));
    try {
      const { data } = await api.post(`/attempts/${attemptRef.current}/autosave`, { answers: list, currentQuestion: currentRef.current });
      endAtRef.current = Date.now() + data.secondsLeft * 1000; // the server's clock corrects ours
      setSavedAt(Date.now());
      setSaveError('');
      return true;
    } catch (err) {
      handleExamError(err);
      return false;
    }
  }, [handleExamError]);

  // ---------- Start / resume ----------
  function applyPaper(data) {
    attemptRef.current = data.attemptId;
    setPaper(data);
    const saved = {};
    for (const a of data.answers || []) if (a.response) saved[a.questionId] = a.response;
    setAnswers(saved);
    setCurrent(Math.min(data.currentQuestion || 0, data.questions.length - 1));
    setViolationCount(data.violationCount || 0);
    endAtRef.current = Date.now() + data.secondsLeft * 1000;
    setSecondsLeft(data.secondsLeft);
    try {
      setFlags(JSON.parse(localStorage.getItem(`flags-${data.attemptId}`)) || {});
    } catch {
      setFlags({});
    }
  }

  function openSocket(attemptId) {
    const socket = connectSocket();
    socketRef.current = socket;
    socket.on('connect', () => socket.emit('attempt:join', attemptId));
    socket.on('attempt:blocked', ({ reason }) => {
      setBlockReason(reason);
      setPhase('paused');
    });
    socket.on('attempt:resumed', async () => {
      try {
        const { data } = await api.get(`/attempts/${attemptId}`);
        endAtRef.current = Date.now() + data.secondsLeft * 1000;
        setSecondsLeft(data.secondsLeft);
        setBlockReason('');
        setPhase('running');
      } catch (err) {
        handleExamError(err);
      }
    });
    socket.on('attempt:submitted', ({ reason }) => finish(reason));
  }

  async function begin() {
    setError('');
    setStarting(true);
    try {
      const rules = rulesRef.current;
      if (rules.webcamRequired && !streamRef.current) {
        const ok = await startCamera();
        if (!ok) throw new Error('This exam needs your webcam. Allow camera access in the browser and try again.');
      }
      if (rules.fullscreenRequired && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
      const { data } = await api.post(`/exams/${examId}/start`);
      if (data.status === 'submitted') {
        finish(data.submitReason || 'manual');
        return;
      }
      applyPaper(data);
      ExamGuardClient.startExam({ attemptId: data.attemptId, apiUrl: SERVER_URL, token: getToken() });
      openSocket(data.attemptId);
      if (data.status === 'blocked') {
        setBlockReason(data.blockReason);
        setPhase('paused');
      } else {
        setPhase('running');
        setTimeout(() => takeSnapshot(), 2000); // first photo at the start
      }
    } catch (err) {
      setError(errorMessage(err));
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } finally {
      setStarting(false);
    }
  }

  // ---------- Timers while the exam is open ----------
  useEffect(() => {
    if (phase !== 'running') return;
    const tick = setInterval(() => {
      const left = Math.max(0, Math.round((endAtRef.current - Date.now()) / 1000));
      setSecondsLeft(left);
      setNow(Date.now());
      if (left <= 0) saveNow(); // the server answers "Time is over" and submits
    }, 1000);
    const save = setInterval(saveNow, AUTOSAVE_MS);
    const photo = setInterval(() => takeSnapshot(), SNAPSHOT_MS);
    return () => {
      clearInterval(tick);
      clearInterval(save);
      clearInterval(photo);
    };
  }, [phase, saveNow, takeSnapshot]);

  useEffect(() => {
    if (phase !== 'running' && phase !== 'paused') return;
    const beat = setInterval(() => socketRef.current?.emit('attempt:heartbeat'), HEARTBEAT_MS);
    return () => clearInterval(beat);
  }, [phase]);

  // ---------- Browser event detection (proposal Table 6) ----------
  useEffect(() => {
    if (phase !== 'running') return;
    const rules = rulesRef.current;

    const onVisibility = () => document.hidden && reportViolation('tab_switch', 'The exam tab was hidden');
    const onBlur = () => setTimeout(() => !document.hidden && reportViolation('window_blur', 'Focus moved to another window'), 200);
    const onFullscreen = () => {
      const full = Boolean(document.fullscreenElement);
      setIsFullscreen(full);
      if (!full && rules.fullscreenRequired) reportViolation('fullscreen_exit', 'Left full-screen mode');
    };
    // "Lockdown on submit only" (logOnly): the actions below are still logged, but not blocked
    const block = !rules.logOnly;
    const verb = block ? 'blocked' : 'logged';
    const onClipboard = (e) => {
      if (!rules.blockClipboard && !rules.logOnly) return;
      if (block) e.preventDefault();
      reportViolation('copy_paste', `${e.type} ${verb}`);
    };
    const onContextMenu = (e) => {
      if (block) e.preventDefault();
      reportViolation('right_click', `Context menu ${verb}`);
    };
    const onKey = (e) => {
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const devtools = key === 'f12' || (ctrl && e.shiftKey && ['i', 'j', 'c'].includes(key)) || (ctrl && ['u', 'p', 's'].includes(key));
      if (devtools) {
        if (block) e.preventDefault();
        reportViolation('devtools_shortcut', `${ctrl ? 'Ctrl+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.key.toUpperCase()} pressed`);
      }
    };
    const onLeave = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreen);
    ['copy', 'cut', 'paste'].forEach((t) => document.addEventListener(t, onClipboard));
    document.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onLeave);
    const offClient = ExamGuardClient.onViolation(({ type, detail }) => {
      setWarning({ type, detail, at: Date.now() });
    });
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreen);
      ['copy', 'cut', 'paste'].forEach((t) => document.removeEventListener(t, onClipboard));
      document.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onLeave);
      if (typeof offClient === 'function') offClient();
    };
  }, [phase, reportViolation]);

  // Hide the warning banner after a few seconds
  useEffect(() => {
    if (!warning) return;
    const t = setTimeout(() => setWarning(null), 6000);
    return () => clearTimeout(t);
  }, [warning]);

  // ---------- Answering ----------
  function setAnswer(questionId, response) {
    setAnswers((old) => ({ ...old, [questionId]: response }));
  }

  function clearAnswer(questionId) {
    setAnswers((old) => ({ ...old, [questionId]: '' }));
  }

  function toggleFlag(questionId) {
    setFlags((old) => {
      const next = { ...old, [questionId]: !old[questionId] };
      localStorage.setItem(`flags-${attemptRef.current}`, JSON.stringify(next));
      return next;
    });
  }

  async function submit() {
    setSubmitting(true);
    try {
      await saveNow();
      try {
        await api.post(`/attempts/${attemptRef.current}/submit`);
      } catch (err) {
        // "Your exam page is not connected": save once more (shows the page is live) and try again
        if (err?.response?.status === 403 && /not connected/i.test(errorMessage(err))) {
          await saveNow();
          await api.post(`/attempts/${attemptRef.current}/submit`);
        } else throw err;
      }
      finish('manual');
    } catch (err) {
      setConfirmOpen(false);
      handleExamError(err);
    } finally {
      setSubmitting(false);
    }
  }

  // =====================================================================
  // Screens
  // =====================================================================
  if (phase === 'loading') {
    return <CenterScreen><div className="text-slate-500">Loading exam...</div></CenterScreen>;
  }

  if (phase === 'error') {
    return (
      <CenterScreen>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600"><Icon name="alert" className="h-7 w-7" /></div>
        <h1 className="mt-3 text-xl font-bold">Cannot open this exam</h1>
        <p className="mt-2 text-slate-600">{error}</p>
        <Link to="/student/exams" className="mt-6 inline-block">
          <Button variant="secondary">← Back to my exams</Button>
        </Link>
      </CenterScreen>
    );
  }

  if (phase === 'finished') {
    return (
      <CenterScreen>
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"><Icon name="check" className="h-8 w-8" /></div>
        <h1 className="mt-4 text-2xl font-bold">{finishReason === 'reset' ? 'Attempt reset' : 'Exam submitted'}</h1>
        <p className="mt-2 text-slate-600">{FINISH_TEXT[finishReason] || FINISH_TEXT.manual}</p>
        <p className="mt-2 text-sm text-slate-500">Objective questions are graded automatically. You will see your result when your teacher publishes it.</p>
        <Link to="/student/exams" className="mt-6 inline-block">
          <Button>Back to my exams</Button>
        </Link>
      </CenterScreen>
    );
  }

  if (phase === 'precheck') {
    const wrongClient =
      (exam.requiredClient === 'desktop' && client !== 'desktop') || (exam.requiredClient === 'extension' && client === 'browser');
    const resuming = exam.attemptStatus === 'in_progress' || exam.attemptStatus === 'blocked';
    return (
      <div className="min-h-screen bg-slate-100 p-4 sm:p-8">
        <div className="mx-auto max-w-3xl">
          <div className="card overflow-hidden">
            <div className="bg-slate-900 px-6 py-5 text-white">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">{exam.courseTitle}</div>
              <h1 className="mt-1 text-2xl font-bold">{exam.title}</h1>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-white/10 px-2.5 py-1">⏱ {exam.durationMin} minutes</span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1"><Icon name="ban" className="h-3.5 w-3.5" /> Max {exam.maxViolations} violations</span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1"><Icon name="monitor" className="h-3.5 w-3.5" /> {CLIENT_LABELS[exam.requiredClient]}</span>
              </div>
            </div>
            <div className="grid gap-6 p-6 md:grid-cols-2">
              <div>
                <h2 className="font-semibold">What is monitored</h2>
                <ul className="mt-3 space-y-2 text-sm text-slate-600">
                  <li className="flex items-center gap-2"><Icon name="shuffle" className="h-4 w-4 text-slate-400" />Switching tabs or minimising the window</li>
                  <li className="flex items-center gap-2"><Icon name="window" className="h-4 w-4 text-slate-400" />Moving focus to another application</li>
                  {exam.fullscreenRequired && <li className="flex items-center gap-2"><Icon name="maximize" className="h-4 w-4 text-slate-400" />Leaving full-screen mode</li>}
                  {(exam.blockClipboard || exam.logOnly) && <li className="flex items-center gap-2"><Icon name="clipboard" className="h-4 w-4 text-slate-400" />Copy, cut and paste ({exam.logOnly ? 'logged' : 'blocked'})</li>}
                  <li className="flex items-center gap-2"><Icon name="pointer" className="h-4 w-4 text-slate-400" />Right-click and DevTools shortcuts ({exam.logOnly ? 'logged' : 'blocked'})</li>
                  {exam.webcamRequired && <li className="flex items-center gap-2"><Icon name="video" className="h-4 w-4 text-slate-400" />A webcam photo every 30-60 seconds and on each violation</li>}
                  <li className="flex items-center gap-2"><Icon name="signal" className="h-4 w-4 text-slate-400" />Long disconnects (more than 60 seconds)</li>
                  {exam.requiredClient !== 'browser' && <li className="flex items-center gap-2"><Icon name="globe" className="h-4 w-4 text-slate-400" />AI websites blocked and AI browser extensions turned off</li>}
                  {exam.requiredClient === 'desktop' && <li className="flex items-center gap-2"><Icon name="ban" className="h-4 w-4 text-slate-400" />Banned apps closed (AI apps, chat, remote desktop, screen recorders)</li>}
                </ul>
                <p className="mt-4 rounded-lg bg-indigo-50 p-3 text-xs text-indigo-800">
                  Violations do not stop your exam: they are logged for your teacher to review. Only reaching the limit of {exam.maxViolations}{' '}
                  submits the exam automatically. Your answers are saved every 5 seconds, so a refresh or power cut does not lose them.
                  Snapshots are seen only by your teacher and admin and are deleted after the retention period.
                </p>
              </div>
              <div>
                <h2 className="font-semibold">Checks</h2>
                <div className="mt-3 overflow-hidden rounded-xl bg-slate-900">
                  {camera === 'on' ? (
                    <video ref={videoRef} autoPlay muted playsInline className="aspect-video w-full -scale-x-100 object-cover" />
                  ) : (
                    <div className="flex aspect-video items-center justify-center text-sm text-slate-400">
                      {camera === 'denied' ? 'Camera blocked: allow it in the browser settings' : 'Camera not started'}
                    </div>
                  )}
                </div>
                {exam.webcamRequired && camera !== 'on' && (
                  <Button variant="secondary" size="sm" className="mt-2" onClick={startCamera}>
                    Test my camera
                  </Button>
                )}
                <ul className="mt-4 space-y-1.5 text-sm">
                  <CheckRow ok={!exam.webcamRequired || camera === 'on'} text={exam.webcamRequired ? 'Webcam allowed' : 'Webcam not required'} />
                  <CheckRow ok={!wrongClient} text={`Program: ${CLIENT_LABELS[client]}`} />
                  <CheckRow ok text={exam.fullscreenRequired ? 'Full-screen starts with the exam' : 'Full-screen not required'} />
                </ul>
                {wrongClient && (
                  <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                    {exam.requiredClient === 'desktop'
                      ? 'This is a lab exam: open it in the ExamGuard Secure desktop app.'
                      : 'Install and turn on the ExamGuard Chrome extension (or use the desktop app) for this exam.'}
                  </p>
                )}
                {problems.length > 0 && (
                  <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    <div className="font-semibold">Fix these before starting:</div>
                    <ul className="mt-1 list-disc pl-5">
                      {problems.map((p, i) => (
                        <li key={i}>{typeof p === 'string' ? p : p.detail || p.type}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
            <div className="border-t border-slate-100 px-6 py-4">
              <label className="flex items-start gap-2 text-sm text-slate-600">
                <input type="checkbox" className="mt-0.5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                I understand what is monitored and I will not use other tabs, apps, devices or people during this exam.
              </label>
              {error && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
              <div className="mt-4 flex flex-wrap justify-between gap-3">
                <Link to="/student/exams">
                  <Button variant="secondary">← Back</Button>
                </Link>
                <Button size="lg" onClick={begin} loading={starting} disabled={!agreed || wrongClient}>
                  {resuming ? 'Continue exam' : 'Start exam'} →
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- running / paused ----------
  const questions = paper.questions;
  const question = questions[current];
  const answeredCount = questions.filter((q) => answers[q.questionId]).length;
  const flaggedCount = questions.filter((q) => flags[q.questionId]).length;
  const savedAgo = savedAt ? Math.max(0, Math.round((now - savedAt) / 1000)) : null;
  const lowTime = secondsLeft <= 60;

  return (
    <div className="flex min-h-screen select-none flex-col bg-slate-100">
      {/* Top bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-4 py-3 text-white sm:px-6">
        <div className="flex items-center gap-3">
          <img src="/shield.svg" alt="" className="h-7 w-7" />
          <div>
            <div className="font-bold">{paper.exam?.title || exam.title}</div>
            <div className="text-xs text-slate-400">{paper.exam?.courseTitle}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          {exam.fullscreenRequired && <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-2.5 py-1 text-indigo-200"><Icon name="maximize" className="h-3.5 w-3.5" />Full-screen</span>}
          {camera === 'on' && <span className="rounded-full bg-red-500/20 px-2.5 py-1 text-red-200">● Webcam recording</span>}
          <span className={`rounded-full px-2.5 py-1 ${saveError ? 'bg-amber-500/20 text-amber-200' : 'bg-emerald-500/20 text-emerald-200'}`}>
            {saveError ? 'Not saved' : 'Auto-saving'}
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-1">
            Violations {violationCount}/{exam.maxViolations}
          </span>
          <div className={`rounded-lg px-3 py-1 text-center ${lowTime ? 'bg-red-600' : 'bg-white text-slate-900'}`}>
            <div className="text-[10px] uppercase opacity-70">Time left</div>
            <div className="font-mono text-lg font-bold leading-tight">{formatDuration(secondsLeft)}</div>
          </div>
        </div>
      </header>

      {warning && (
        <div className="bg-red-600 px-6 py-2.5 text-sm font-medium text-white">
          <Icon name="alert" className="h-4 w-4" /> {VIOLATION_LABELS[warning.type] || warning.type} detected and reported to your teacher
          {warning.count ? ` · ${warning.count} of ${exam.maxViolations} allowed` : ''}
          {warning.detail ? ` · ${warning.detail}` : ''}
        </div>
      )}
      {saveError && <div className="bg-amber-100 px-6 py-2 text-sm text-amber-900">{saveError}</div>}

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-6 p-4 sm:p-6 lg:grid-cols-[1fr_300px]">
        {/* Question */}
        <section className="card p-6">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="text-indigo-700">
              Question {current + 1} of {questions.length}
            </span>
            {question.topic && <Badge color="blue">{question.topic}</Badge>}
            <Badge color="amber">
              {question.marks} mark{question.marks === 1 ? '' : 's'}
            </Badge>
            {flags[question.questionId] && <Badge color="amber"><Icon name="flag" className="h-3 w-3" /> Flagged</Badge>}
          </div>
          <h2 className="mt-3 whitespace-pre-line text-xl font-bold leading-snug text-slate-900">{question.text}</h2>

          <div className="mt-6 space-y-3">
            {question.type === 'short_answer' ? (
              <textarea
                className="input min-h-48 select-text text-base"
                placeholder="Type your answer here..."
                value={answers[question.questionId] || ''}
                onChange={(e) => setAnswer(question.questionId, e.target.value)}
              />
            ) : (
              question.options.map((option, i) => {
                const chosen = answers[question.questionId] === option;
                return (
                  <button
                    key={option}
                    onClick={() => setAnswer(question.questionId, option)}
                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3.5 text-left transition ${
                      chosen ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                        chosen ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {LETTERS[i]}
                    </span>
                    <span className={chosen ? 'font-semibold text-indigo-800' : ''}>{option}</span>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={current === 0} onClick={() => setCurrent(current - 1)}>
              ← Previous
            </Button>
            <Button variant="warning" onClick={() => toggleFlag(question.questionId)}>
              <Icon name="flag" className="h-3.5 w-3.5" /> {flags[question.questionId] ? 'Unflag' : 'Flag for review'}
            </Button>
            {answers[question.questionId] && (
              <Button variant="ghost" onClick={() => clearAnswer(question.questionId)}>
                Clear answer
              </Button>
            )}
            {current < questions.length - 1 ? (
              <Button onClick={() => setCurrent(current + 1)}>Next →</Button>
            ) : (
              <Button variant="success" onClick={() => setConfirmOpen(true)}>
                Finish & submit
              </Button>
            )}
            <span className="ml-auto text-xs font-semibold text-emerald-700">
              {savedAgo !== null && !saveError ? `Saved ${savedAgo}s ago` : ''}
            </span>
          </div>
        </section>

        {/* Navigator */}
        <aside className="space-y-4">
          <div className="card p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Question navigator</div>
            <div className="mt-3 grid grid-cols-5 gap-2">
              {questions.map((q, i) => {
                const answered = Boolean(answers[q.questionId]);
                const flagged = flags[q.questionId];
                return (
                  <button
                    key={q.questionId}
                    onClick={() => setCurrent(i)}
                    className={`h-9 rounded-lg text-sm font-bold transition ${
                      flagged
                        ? 'border-2 border-amber-400 bg-amber-50 text-amber-700'
                        : answered
                          ? 'bg-indigo-600 text-white'
                          : 'border border-slate-300 bg-white text-slate-600'
                    } ${i === current ? 'ring-2 ring-indigo-300 ring-offset-1' : ''}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 space-y-1 text-xs text-slate-500">
              <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-indigo-600" />Answered ({answeredCount})</div>
              <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-amber-400" />Flagged ({flaggedCount})</div>
              <div className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-slate-300 bg-white" />Not answered ({questions.length - answeredCount})</div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="relative bg-slate-900">
              {camera === 'on' ? (
                <video ref={videoRef} autoPlay muted playsInline className="aspect-video w-full -scale-x-100 object-cover" />
              ) : (
                <div className="flex aspect-video items-center justify-center text-xs text-slate-400">Webcam off</div>
              )}
              {camera === 'on' && <span className="absolute left-2 top-2 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">● REC</span>}
            </div>
          </div>

          <div className="card p-4">
            <div className="flex justify-between text-xs font-semibold text-slate-600">
              <span>Progress</span>
              <span>
                {answeredCount} / {questions.length}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-indigo-500" style={{ width: `${(answeredCount / questions.length) * 100}%` }} />
            </div>
            <Button className="mt-4 w-full" onClick={() => setConfirmOpen(true)}>
              Submit exam
            </Button>
          </div>
        </aside>
      </div>

      {/* Paused by the teacher */}
      {phase === 'paused' && (
        <Overlay>
          <div className="text-5xl">⏸️</div>
          <h2 className="mt-3 text-xl font-bold">Your exam is paused by your teacher</h2>
          <p className="mt-2 text-slate-600">{blockReason || 'Please wait.'}</p>
          <p className="mt-2 text-sm text-slate-500">The timer is stopped. You get the lost time back when your teacher resumes the exam.</p>
        </Overlay>
      )}

      {/* Left full screen */}
      {phase === 'running' && exam.fullscreenRequired && !isFullscreen && (
        <Overlay>
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-300"><Icon name="maximize" className="h-7 w-7" /></div>
          <h2 className="mt-3 text-xl font-bold">Return to full-screen</h2>
          <p className="mt-2 text-slate-600">Leaving full-screen was logged. Go back to continue your exam.</p>
          <Button className="mt-5" onClick={() => document.documentElement.requestFullscreen().catch(() => {})}>
            Go back to full-screen
          </Button>
        </Overlay>
      )}

      <Modal
        open={confirmOpen}
        title="Submit your exam?"
        onClose={() => setConfirmOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              Keep working
            </Button>
            <Button variant="success" onClick={submit} loading={submitting}>
              Submit now
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          You answered <b>{answeredCount}</b> of <b>{questions.length}</b> questions.
          {questions.length - answeredCount > 0 && <span className="text-red-600"> {questions.length - answeredCount} not answered.</span>}
          {flaggedCount > 0 && <span className="text-amber-700"> {flaggedCount} flagged for review.</span>}
        </p>
        <p className="mt-2 text-sm text-slate-500">After submitting you cannot change your answers.</p>
      </Modal>
    </div>
  );
}

function CenterScreen({ children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="card w-full max-w-md p-8 text-center">{children}</div>
    </div>
  );
}

function Overlay({ children }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/80 p-6 backdrop-blur-sm">
      <div className="card w-full max-w-md p-8 text-center">{children}</div>
    </div>
  );
}

function CheckRow({ ok, text }) {
  return (
    <li className={`flex items-center gap-2 ${ok ? 'text-emerald-700' : 'text-red-600'}`}>
      <Icon name={ok ? 'checkCircle' : 'xCircle'} className={`h-4 w-4 ${ok ? 'text-emerald-500' : 'text-red-500'}`} />
      {text}
    </li>
  );
}
