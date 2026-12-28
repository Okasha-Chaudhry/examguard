// ExamGuard client bridge, for the React exam page.
// Talks to the ExamGuard desktop app or Chrome extension, if the student has one of them.
//
// Usage on the exam page:
//
//   import ExamGuardClient from './examguard-client';
//
//   const client = await ExamGuardClient.detect();        // 'desktop', 'extension' or 'browser'
//   ExamGuardClient.onPrecheck((problems) => ...);         // desktop app only: things to fix before starting
//   ExamGuardClient.startExam({ attemptId, apiUrl, token }); // after POST /api/exams/:id/start
//   ...
//   ExamGuardClient.endExam();                             // after submit, or when the attempt:submitted event comes
//
// While the exam runs, everything the app / extension finds (banned app, AI website, VM ...) is sent
// to POST /api/violation automatically with the student's token.

let listeners = { violation: [], precheck: [] };
let clientInfo = { client: 'browser', version: null };
let exam = null; // { attemptId, apiUrl, token }

function toClient(message) {
  window.postMessage({ examguard: 'page', ...message }, window.location.origin);
}

async function reportViolation(violationType, detail) {
  if (!exam) return;
  try {
    await fetch(`${exam.apiUrl}/api/violation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${exam.token}` },
      body: JSON.stringify({ attemptId: exam.attemptId, type: violationType, detail }),
    });
  } catch (err) {
    console.log('ExamGuard: could not report a violation', err);
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || event.data.examguard !== 'client') return;
  const message = event.data;

  if (message.type === 'hello') clientInfo = { client: message.client, version: message.version };
  if (message.type === 'precheck') listeners.precheck.forEach((fn) => fn(message.problems));
  if (message.type === 'violation') {
    reportViolation(message.violationType, message.detail);
    listeners.violation.forEach((fn) => fn({ type: message.violationType, detail: message.detail }));
  }
});

const ExamGuardClient = {
  // Which ExamGuard program is around this page: 'desktop', 'extension' or 'browser' (neither)
  detect(timeoutMs = 1500) {
    return new Promise((resolve) => {
      if (clientInfo.client !== 'browser') return resolve(clientInfo.client);
      const done = (event) => {
        if (event.source === window && event.data && event.data.examguard === 'client' && event.data.type === 'hello') {
          window.removeEventListener('message', done);
          resolve(event.data.client);
        }
      };
      window.addEventListener('message', done);
      toClient({ type: 'ping' });
      setTimeout(() => {
        window.removeEventListener('message', done);
        resolve(clientInfo.client);
      }, timeoutMs);
    });
  },

  // { client: 'desktop', version: '1.0.0' }
  getInfo() {
    return clientInfo;
  },

  startExam({ attemptId, apiUrl, token }) {
    exam = { attemptId, apiUrl: apiUrl.replace(/\/$/, ''), token };
    toClient({ type: 'exam-start', attemptId, apiUrl: exam.apiUrl });
  },

  endExam() {
    exam = null;
    toClient({ type: 'exam-end' });
  },

  // Called with { type, detail } for every finding (to show a warning on screen)
  // Returns a function that removes the listener again
  onViolation(fn) {
    listeners.violation.push(fn);
    return () => {
      listeners.violation = listeners.violation.filter((f) => f !== fn);
    };
  },

  // Desktop app only, before the exam: [{ type, detail }] the student should fix (e.g. close ChatGPT)
  onPrecheck(fn) {
    listeners.precheck.push(fn);
    return () => {
      listeners.precheck = listeners.precheck.filter((f) => f !== fn);
    };
  },
};

if (typeof window !== 'undefined') window.ExamGuardClient = ExamGuardClient;
export default ExamGuardClient;
