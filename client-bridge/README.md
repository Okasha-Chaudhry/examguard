# Frontend: connecting the exam page to the desktop app / extension

Copy `examguard-client.js` into the React app (e.g. `src/lib/examguard-client.js`).

```js
import ExamGuardClient from '../lib/examguard-client';

// Before starting: which ExamGuard program is around the page?
const client = await ExamGuardClient.detect(); // 'desktop', 'extension' or 'browser'
if (exam.requiredClient === 'desktop' && client !== 'desktop') showMessage('Open this exam in the ExamGuard app');
if (exam.requiredClient === 'extension' && client === 'browser') showMessage('Install the ExamGuard Chrome extension');

// Desktop app only: problems to fix before starting (e.g. close ChatGPT)
ExamGuardClient.onPrecheck((problems) => setProblems(problems));

// After POST /api/exams/:id/start
ExamGuardClient.startExam({ attemptId, apiUrl: API_URL, token });
ExamGuardClient.onViolation((v) => toast(`Warning: ${v.type} (${v.detail})`));

// After submitting, or on the socket event attempt:submitted
ExamGuardClient.endExam();
```

Findings are sent to `POST /api/violation` with `{ attemptId, type, detail }` automatically.

New things from the API:
- exam: `requiredClient` = `browser` | `extension` | `desktop` (teacher picks it in the exam form)
- monitor: `requiredClient`, and for each student `client`
- violations: `detail`
- admin security policy: `bannedApps`, `bannedSites`, `closeBannedApps` (send the whole list to change it)
- 403 "This exam must be taken in the ExamGuard desktop app / Chrome extension"
