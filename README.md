# ExamGuard: Online Exam Proctoring System

ExamGuard is a free, browser-based exam platform that deters cheating, protects every answer and gives teachers real evidence. This repository has the complete application: the **React frontend**, the **backend** (NestJS + PostgreSQL), the **lab lockdown desktop app** (Electron) and the **Chrome extension**.

| Folder | What it is |
|---|---|
| `frontend/` | React web app (Vite, Tailwind CSS, React Router, Axios, Chart.js, Socket.io client) for students, teachers and admins |
| `server/` | Backend API + Socket.IO (NestJS, TypeScript, PostgreSQL on Neon) |
| `desktop/` | Electron app: locked exam window, closes banned apps, finds local AI / VM / AI in VS Code |
| `extension/` | Chrome extension: blocks AI websites and AI extensions during the exam |
| `client-bridge/` | `examguard-client.js`: copy into React to talk to the desktop app / extension |

---

## 1. Run the backend

```
cd server
npm install
copy .env.example .env      (then fill in DATABASE_URL and JWT_SECRET, ask Okasha for the Neon link)
npm run seed                (once: creates demo data)
npm run dev                 (API on http://localhost:5000)
```

Demo accounts (password for all: `Password123`):

| Role | Email |
|---|---|
| Admin | `admin@examguard.test` |
| Teacher | `teacher@examguard.test` |
| Student | `student@examguard.test` (already in course `CS-301L`, join code `FSWD26`) |

The demo course has a published exam **Demo Quiz**, an assignment **REST APIs**, an announcement, a question bank with 11 questions in 5 topics and three more students (`ahmed@`, `fatima@`, `sara@examguard.test`).

Optional `.env` values: `CLOUDINARY_*` (snapshots go to Cloudinary; without them they are saved in `server/uploads`), `ANTHROPIC_API_KEY` (AI grading of assignments with Claude), `RESEND_API_KEY` + `MAIL_FROM` (exam reminder and result emails), `SNAPSHOT_RETENTION_DAYS` (default 30).

## 1b. Run the frontend

```
cd frontend
npm install
copy .env.example .env      (VITE_SERVER_URL=http://localhost:5000)
npm run dev                 (app on http://localhost:5173)
```

`npm run build` makes the production files in `frontend/dist` (deploy to Vercel; the backend goes to Render).

## Scope coverage (proposal → code)

| Proposal module | Where it is |
|---|---|
| 1 Authentication and roles | `/login` with role selection, `/register`, JWT, role-protected routes, profile, change password, logout on all devices |
| 2 Courses and enrollment | Teacher: My Courses (create, edit, semester, archive, delete, join code). Student: join with code. Roster with sections, remove student |
| 3 Question bank | Question Banks page: banks CRUD, MCQ / true-false / short-answer with topic, difficulty, marks, filters |
| 4 Exam builder | `/teacher/exams/new`: window, duration, rules per topic / difficulty / type, shuffle, webcam, full-screen, clipboard blocking, max violations, attendance, delivery mode |
| 5 Randomized papers | Server paper generator: different questions and option order per student (`shuffle`) |
| 6 Exam-taking screen | `/exam/:id`: full-screen, question navigator, flag-for-review, clear answer, server-driven countdown, webcam status, auto-save indicator |
| 7 Auto-save and resume | Every 5 seconds; refresh or reconnect gives back the same paper, answers, question and time |
| 8 Violation detection | Tab switch, window blur, copy/paste, right-click, full-screen exit, DevTools / print shortcuts, webcam off, long disconnect (60 s, server cron) |
| 9 Auto-submit and grading | Cron every 30 s at `endsAt`, at the violation limit, when the exam closes; MCQ / true-false graded instantly |
| 10 Webcam snapshots | Every 45 s and on each violation, stored in Cloudinary (or locally), auto-deleted after the retention period |
| 11 Live teacher dashboard | `/teacher/exams/:id/monitor`: real-time grid over Socket.io, latest snapshot, live event feed, pause / resume / submit |
| 12 Integrity reports & exports | `/teacher/attempts/:id`: risk score, violation timeline (mark reviewed, dismiss false flag), snapshots (flag suspicious), manual grading, risk override, PDF; Excel per exam; analytics charts |
| 13 Lab lockdown desktop app | `desktop/` (kiosk, banned apps, local AI, VM, AI in VS Code) + `extension/`, chosen per exam with "Delivery mode" |

CRUD entities: users, courses, enrollments, question banks, questions, exams, attempts, answers, violations, snapshots, results, **announcements**, plus departments, assignments and submissions.
APIs: Cloudinary, Socket.io, Resend (email), Anthropic Claude (AI assignment grading), and the browser APIs Page Visibility, Fullscreen, Clipboard, MediaDevices and Keyboard events.

---

## 2. Basics for every request

- Base URL: `http://localhost:5000/api` (put it in `.env` of React, e.g. `VITE_API_URL`)
- Send JSON: header `Content-Type: application/json`
- After login, send the token on **every** request: `Authorization: Bearer <token>`
- The token lasts 8 hours. Keep it in `localStorage` together with the `user` object.
- **Every error** comes back as `{ "message": "..." }`. Show `message` to the user.
- Dates are ISO strings (`2026-12-05T10:00:00.000Z`). Show them with `new Date(value).toLocaleString()`.

| Status | Meaning | What the frontend should do |
|---|---|---|
| 200 / 201 | OK / created | |
| 400 | Wrong input | Show `message` next to the form |
| 401 | Not logged in, token expired, or logged out on another device | Clear the token, go to the login page |
| 403 | Not allowed (wrong role, not present, wrong client ...) | Show `message` |
| 404 | Not found | Show `message` |
| 409 | Conflict (already exists, already submitted, time over) | Show `message`, reload the data |
| 423 | Exam is paused by the teacher | Show the "blocked" screen (see section 5) |

Simple helper you can use everywhere:

```js
const API = import.meta.env.VITE_API_URL; // http://localhost:5000/api

export async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('token')}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401) {
    localStorage.clear();
    window.location.href = '/login';
  }
  if (!res.ok) throw Object.assign(new Error(data?.message || 'Request failed'), { status: res.status });
  return data;
}
```

---

## 3. Pages per role

**Everyone:** Login, Register (students only), Profile (change name), Change password, Logout.

**Student:** Join course (with code), My exams, **Exam page**, My results, My assignments (submit + see marks).

**Teacher:** My courses (+ roster, remove student), Question banks + questions, Exams (create / edit / publish), **Live monitor** (block / resume / force submit), Attendance, Integrity report (+ PDF), Grade short answers, Results Excel, Publish results, Assignments (submissions, AI score, approve marks), Plagiarism check.

**Admin:** Users (create / edit / block / reset password / delete), Departments, All courses, Audit logs, Security policy (weights, risk levels, **banned apps and websites**).

---

## 4. API reference

`:id` = number in the URL. "Body" = JSON you send.

### Auth (`/api/auth`)

| Method | Path | Who | Body | Returns |
|---|---|---|---|---|
| POST | `/auth/register` | anyone | `{ name, email, password, rollNo }` (password 8+ chars) | `{ token, user }` |
| POST | `/auth/login` | anyone | `{ email, password }` | `{ token, user }` |
| GET | `/auth/me` | logged in | | `user` |
| PATCH | `/auth/me` | logged in | `{ name }` | `user` |
| PATCH | `/auth/password` | logged in | `{ currentPassword, newPassword }` | `{ token, user }` **save the new token** |
| POST | `/auth/logout` | logged in | | `{ message }` then clear localStorage |

`user` = `{ id, name, email, role, rollNo, departmentId, isActive }`, `role` is `admin`, `teacher` or `student`.

Logout ends the session on **all devices**. Show the login page after it.

### Courses (`/api/courses`)

| Method | Path | Who | Body / query | Returns |
|---|---|---|---|---|
| GET | `/courses` | all | | teacher: own courses, student: joined courses, admin: all |
| POST | `/courses` | teacher | `{ title, code, departmentId? }` | course (with `joinCode` to give students) |
| PATCH | `/courses/:id` | teacher, admin | `{ title?, code? }` | course |
| DELETE | `/courses/:id` | teacher, admin | | only works if the course has no exams / banks / assignments (409) |
| POST | `/courses/join` | student | `{ joinCode }` | `{ message, courseId }` |
| GET | `/courses/:id/roster` | teacher, admin | | `[{ id, name, email, rollNo, joinedAt }]` |
| PATCH | `/courses/:id/students/:studentId` | teacher, admin | `{ section }` | `{ studentId, section }` |
| DELETE | `/courses/:id/students/:studentId` | teacher, admin | | `{ message }` |

Course fields also include `semester` and `archived` (send `{ archived: true }` with PATCH to archive; students stop seeing it).

### Announcements (`/api/announcements`)

| Method | Path | Who | Body / query | Returns |
|---|---|---|---|---|
| GET | `/announcements?courseId=1` | all | `courseId` optional (without it: every course you can see) | announcements with `courseCode`, `teacherName` |
| POST | `/announcements` | teacher, admin | `{ courseId, title, body }` | announcement |
| PATCH | `/announcements/:id` | teacher, admin | `{ title?, body? }` | announcement |
| DELETE | `/announcements/:id` | teacher, admin | | `{ message }` |

### Question banks (`/api/banks`), teacher and admin only

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/banks?courseId=1` | | banks of the course |
| POST | `/banks` | `{ courseId, name }` | bank |
| PATCH | `/banks/:id` | `{ name }` | bank |
| DELETE | `/banks/:id` | | 409 if an exam uses it |
| GET | `/banks/:id/questions` | | questions |
| POST | `/banks/:id/questions` | see below | question |
| PATCH | `/banks/questions/:questionId` | any question field | question |
| DELETE | `/banks/questions/:questionId` | | `{ message }` |

Question body: `{ type, text, topic, difficulty, options, correctAnswer, marks }`
- `type`: `mcq`, `true_false` or `short_answer`
- `difficulty`: `easy`, `medium` (default) or `hard`
- `mcq`: `options` = list of 2+ texts, `correctAnswer` must be one of them
- `true_false`: options are set to `["True", "False"]` by the server, `correctAnswer` = `"True"` or `"False"`
- `short_answer`: no options, no correct answer (the teacher grades it)

### Exams (`/api/exams`)

| Method | Path | Who | Body / query | Returns |
|---|---|---|---|---|
| GET | `/exams?courseId=1` | teacher, admin | | exams of the course |
| GET | `/exams` | student | | published exams of joined courses |
| POST | `/exams` | teacher, admin | see below | exam |
| PATCH | `/exams/:id` | teacher, admin | same fields | after students started, only `attendanceRequired` and `closesAt` can change |
| DELETE | `/exams/:id` | teacher, admin | | only if nobody started (409) |
| POST | `/exams/:id/publish` | teacher, admin | | exam (400 if the bank has too few questions) |
| POST | `/exams/:id/publish-results` | teacher, admin | | 409 until every attempt is submitted and graded (also emails students) |
| POST | `/exams/:id/withdraw-results` | teacher, admin | | students stop seeing the results |
| GET | `/exams/:id/results` | teacher, admin | | `{ exam, stats, topics, attempts }` for the results page and charts |

Exam rules (all `true` by default): `shuffle`, `webcamRequired`, `fullscreenRequired`, `blockClipboard`. `GET /exams` without `courseId` gives a teacher all their exams (with `courseCode`, `attemptCount`); for a student each exam also has `attemptId` and `attemptStatus`.

Exam body:
```json
{
  "courseId": 1,
  "bankId": 1,
  "title": "Mid Term",
  "durationMin": 30,
  "opensAt": "2026-12-10T09:00:00Z",
  "closesAt": "2026-12-10T12:00:00Z",
  "maxViolations": 5,
  "attendanceRequired": false,
  "requiredClient": "browser",
  "distribution": [
    { "type": "mcq", "count": 2 },
    { "topic": "react", "difficulty": "hard", "count": 1 }
  ]
}
```
- `distribution`: rules for the random paper. Each rule has `count` and optional `topic`, `difficulty`, `type`. Every student gets different questions.
- `requiredClient`: `browser` (any browser), `extension` (ExamGuard Chrome extension, or the desktop app) or `desktop` (ExamGuard desktop app only). Show it as a dropdown in the exam form.
- `attendanceRequired`: if true, only students the teacher marked present can start and submit.

### Student exam (`/api`), student only

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/exams/:id/start` | | `paper` (also used to **resume** after a refresh) |
| GET | `/attempts/:id` | | `paper` |
| POST | `/attempts/:id/autosave` | `{ answers: [{ questionId, response }], currentQuestion }` | `{ message, secondsLeft }` |
| POST | `/attempts/:id/submit` | | `{ message, objectiveScore }` |
| POST | `/violation` | `{ attemptId, type, detail? }` | `{ violationCount, riskScore, riskLevel, autoSubmitted, ... }` |
| POST | `/attempts/:id/snapshots` | `{ image, violationId? }` | snapshot |
| GET | `/results/me` | | `[{ exam, totalScore, maxScore, answers: [{ questionId, response, marks, feedback }] }]` (only published results) |

`paper` = 
```json
{
  "attemptId": 7, "status": "in_progress", "startedAt": "...", "endsAt": "...",
  "secondsLeft": 1795,
  "questions": [{ "questionId": 3, "type": "mcq", "text": "...", "options": ["..."], "marks": 1 }],
  "answers": [{ "questionId": 3, "response": "useState" }]
}
```
- The correct answers are never sent to the student.
- `blockReason` is added only while the teacher has paused the exam (`status: "blocked"`).
- `response` is always text: the chosen option, `"True"`/`"False"`, or the typed answer.
- `image` for snapshots: a webcam picture as a data URL, `canvas.toDataURL('image/jpeg', 0.6)` (JPEG or PNG, max 2 MB).

Violation `type` values the **exam page** sends itself:

| type | When |
|---|---|
| `tab_switch` | `document.visibilitychange` and the page is hidden |
| `window_blur` | `window` `blur` |
| `fullscreen_exit` | `fullscreenchange` and no longer full screen |
| `copy_paste` | `copy`, `cut` or `paste` event |
| `right_click` | `contextmenu` event (also call `preventDefault()`) |
| `camera_off` | webcam stream stopped or permission denied |

These types come from the desktop app / extension through `examguard-client.js` (you do not send them yourself): `blocked_app`, `local_llm`, `vm_detected`, `ai_in_editor`, `second_screen`, `ai_website`, `ai_extension`.

When `autoSubmitted` is `true` the student reached `maxViolations`: the exam is over, show the "submitted" screen.

### Teacher during the exam

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/exams/:id/monitor` | | `{ exam, attendanceRequired, requiredClient, students: [...] }` |
| POST | `/attempts/:id/block` | `{ reason }` | `{ attemptId, status: 'blocked', blockReason }` |
| POST | `/attempts/:id/resume` | | `{ attemptId, status, endsAt }` (student gets the paused time back) |
| POST | `/attempts/:id/force-submit` | | `{ attemptId, status, totalScore }` |
| GET | `/exams/:id/attendance` | | `{ attendanceRequired, students: [{ id, name, rollNo, present, markedAt }] }` |
| PUT | `/exams/:id/attendance` | `{ studentIds: [1, 2], present: true }` | same as GET |

Each monitor student: `{ attemptId, student: { id, name, rollNo }, status, blockReason, online, lastSeenAt, markedPresent, client, endsAt, currentQuestion, violationCount, riskScore, riskLevel }`
- `status`: `in_progress`, `blocked` or `submitted`
- `online`: the exam page is open right now (green dot)
- `riskLevel`: `low`, `medium`, `high` (color it green / orange / red)
- `client`: what the student uses: `browser`, `extension` or `desktop`

Load the monitor once with GET, then keep it up to date with Socket.IO events (section 6).

### Reports and grading, teacher and admin

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/attempts/:id/report` | | `{ exam, attempt, student, answers, violations, snapshots, riskLevel }` |
| GET | `/attempts/:id/pdf` | | PDF file |
| GET | `/exams/:id/excel` | | Excel file |
| PATCH | `/attempts/:id/grade` | `{ grades: [{ questionId, marks, feedback }] }` | `{ totalScore, gradingComplete }` (short answers only) |
| PATCH | `/attempts/:id/risk` | `{ level }`: `low`, `medium` or `high` | `{ riskLevel }` |
| GET | `/exams/:id/plagiarism?threshold=50` | | short answers that look copied, per question |
| PATCH | `/violations/:id` | `{ reviewed?, dismissed? }` | dismissed = false flag, its weight leaves the risk score |
| PATCH | `/snapshots/:id` | `{ flagged }` | mark a snapshot as suspicious |
| DELETE | `/attempts/:id/violations` | admin only | purge all violations of an attempt |
| DELETE | `/attempts/:id` | admin only | reset an attempt so the student can start again |

**Downloads need the token**, so a plain `<a href>` will not work. Download like this:

```js
async function download(path, fileName) {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
  const blob = await res.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
}
// download(`/attempts/${id}/pdf`, 'integrity-report.pdf')
// download(`/exams/${id}/excel`, 'results.xlsx')
```

### Assignments

| Method | Path | Who | Body / query | Returns |
|---|---|---|---|---|
| GET | `/assignments?courseId=1` | all | `courseId` optional | teacher: own, student: published (no rubric) |
| POST | `/assignments` | teacher | `{ courseId, title, description, rubric, maxMarks, dueAt }` | assignment |
| PATCH | `/assignments/:id` | teacher | any of those fields | assignment |
| DELETE | `/assignments/:id` | teacher | | `{ message }` |
| POST | `/assignments/:id/publish` | teacher | | assignment (students can see it now) |
| GET | `/assignments/:id/submissions` | teacher | | submissions with `student`, `status`, `aiScore`, `aiReason`, `aiError`, `finalScore` |
| POST | `/submissions/:id/ai-grade` | teacher | | submission (run the AI again) |
| PATCH | `/submissions/:id/approve` | teacher | `{ score?, feedback? }` (empty = accept the AI score) | submission |
| POST | `/assignments/:id/publish-results` | teacher | | 409 until all submissions are approved |
| GET | `/assignments/:id/plagiarism?threshold=50` | teacher | | `{ pairs: [{ studentA, studentB, similarity, overlap, matchedText }] }` |
| POST | `/assignments/:id/submit` | student | `{ text }` | `{ message, submittedAt }` (can re-submit until the due date) |
| GET | `/assignments/:id/my-submission` | student | | `null` or `{ text, submittedAt, graded, score, maxMarks, feedback }` |

Submission `status`: `submitted` → `ai_graded` → `approved`. The AI grading needs an API key on the server. **Without it**, `aiScore` stays empty and `aiError` has the reason: the teacher just types the score and approves. The student sees marks only after approve + publish results.

### Admin (`/api/admin`), admin only

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/admin/users` | | users |
| POST | `/admin/users` | `{ name, email, password, role, rollNo?, departmentId? }` | user |
| PATCH | `/admin/users/:id` | `{ name?, email?, role?, isActive?, rollNo?, departmentId?, password? }` | user (`isActive: false` blocks the account, `password` resets it) |
| DELETE | `/admin/users/:id` | | 409 if the user has data: block instead |
| GET / POST | `/admin/departments` | `{ name, code }` | |
| PATCH / DELETE | `/admin/departments/:id` | `{ name?, code? }` | 409 if still in use |
| GET | `/admin/courses` | | all courses with `teacherName` |
| GET | `/admin/audit-logs` | | last 100 actions: `{ action, at, userName, userRole }` |
| GET | `/admin/security-policy` | | policy |
| PATCH | `/admin/security-policy` | see below | policy |

Security policy fields: `violationWeights` (`{ tab_switch: 5, ... }`), `mediumRiskScore`, `highRiskScore`, `defaultMaxViolations`, `bannedApps` (list of program names), `bannedSites` (list of websites), `closeBannedApps` (true = the desktop app closes them, false = only reports).
For the ban lists send the **whole new list**. To allow an app, remove it from the list. A good UI: a list with a delete button and an "add" input.

---

## 5. The exam page step by step

This is the most important page. Follow these steps:

1. **Before starting**: check the exam's `requiredClient`.
   ```js
   import ExamGuardClient from './lib/examguard-client';
   const client = await ExamGuardClient.detect(); // 'desktop', 'extension' or 'browser'
   if (exam.requiredClient === 'desktop' && client !== 'desktop') show('Open this exam in the ExamGuard desktop app');
   if (exam.requiredClient === 'extension' && client === 'browser') show('Install the ExamGuard Chrome extension');
   ExamGuardClient.onPrecheck((problems) => setProblems(problems)); // desktop app: e.g. "close ChatGPT"
   ```
2. **Start**: `POST /exams/:id/start` → `paper`. Then:
   - `ExamGuardClient.startExam({ attemptId, apiUrl: 'http://localhost:5000', token })` (`apiUrl` without `/api`)
   - connect the socket and `emit('attempt:join', attemptId)` (section 6)
   - ask for full screen (`document.documentElement.requestFullscreen()`) and start the webcam
3. **Timer**: count down from `secondsLeft` (do not trust the PC clock). Every autosave answer gives a fresh `secondsLeft`, use it to correct the timer.
4. **Autosave every 5 seconds**: `POST /attempts/:id/autosave` with all answers and `currentQuestion` (the index the student is on). This also tells the server the page is open.
5. **Violations**: add the event listeners from the table in section 4, send `POST /violation`. If the answer has `autoSubmitted: true`, end the exam.
6. **Webcam**: every 30-60 seconds (and right after a violation, with `violationId`) send a snapshot.
7. **Submit**: `POST /attempts/:id/submit`. If it says "Your exam page is not connected", the autosave stopped: autosave once and try again.
8. **After submit** (button, time over, violation limit, teacher): call `ExamGuardClient.endExam()`, exit full screen, stop the webcam, show "submitted".
9. **Refresh / crash**: call `POST /exams/:id/start` again, it gives back the same paper and the saved answers.

Errors on the exam page:
- **423**: the teacher paused the exam. Show a "paused" screen with `blockReason`, stop the timer, wait for the `attempt:resumed` socket event.
- **409** "Time is over" or "already submitted": go to step 8.
- **403** "must be taken in the ExamGuard desktop app / extension": show that message.

---

## 6. Socket.IO (live updates)

```
npm install socket.io-client
```

```js
import { io } from 'socket.io-client';
const socket = io('http://localhost:5000', { auth: { token: localStorage.getItem('token') } });
```

**Student exam page**

| Send | When |
|---|---|
| `socket.emit('attempt:join', attemptId)` | after start / resume |
| `socket.emit('attempt:heartbeat')` | every 10 seconds |

| Listen | Data | Do |
|---|---|---|
| `attempt:blocked` | `{ reason }` | show "paused by your teacher", stop the timer |
| `attempt:resumed` | `{ endsAt }` | hide the paused screen, `GET /attempts/:id` for the new `secondsLeft` |
| `attempt:submitted` | `{ reason }` | exam is over (reason: `manual`, `time_expired`, `violation_limit`, `teacher`, `exam_closed`) |

**Teacher monitor page**

```js
socket.emit('monitor:join', examId, (answer) => { if (!answer.ok) alert(answer.message); });
```

| Listen | Data | Do |
|---|---|---|
| `attempt:status` | `{ attemptId, status, reason? }` | status: `active`, `online`, `disconnected`, `blocked`, `submitted`. Update that row. A new `active` attemptId = a new student started, reload the monitor. |
| `attempt:progress` | `{ attemptId, currentQuestion }` | update the question number |
| `violation` | `{ attemptId, type, detail, violationCount, riskScore, riskLevel }` | update counts, show a warning |
| `snapshot` | `{ attemptId, imageUrl }` | show the latest webcam picture |

Disconnect the socket (`socket.disconnect()`) when leaving the page or on logout.

---

## 7. Desktop app and Chrome extension

Copy `client-bridge/examguard-client.js` into React (e.g. `src/lib/`). It does all the talking for you:

| Function | Use |
|---|---|
| `await ExamGuardClient.detect()` | `'desktop'`, `'extension'` or `'browser'` |
| `ExamGuardClient.getInfo()` | `{ client, version }` |
| `ExamGuardClient.onPrecheck(fn)` | desktop app: list of problems to fix before starting |
| `ExamGuardClient.startExam({ attemptId, apiUrl, token })` | after start, turns on blocking + checks |
| `ExamGuardClient.onViolation(fn)` | `{ type, detail }` for a warning toast (it is already reported to the server) |
| `ExamGuardClient.endExam()` | after submit, turns blocking off |

To test:
- **Desktop app**: `cd desktop`, `npm install`, `npm run dev` (normal window). It opens `http://localhost:5173`, so run React first. `npm start` = real locked kiosk mode.
- **Extension**: `chrome://extensions` → Developer mode → Load unpacked → `extension` folder.

The server checks the client by itself: if an exam needs the desktop app and the student opens it in Chrome, start / autosave / submit answer **403**.

---

## 8. Checklist

- [x] Login / register / logout / change password / profile
- [x] Protected routes per role (`user.role`), 401 → login page
- [x] Student: join course, course feed, exam list, exam page (sections 5 + 6), results with topics and answer review, assignments
- [x] Teacher: courses, roster + sections, announcements, banks + questions, exam builder, attendance, live monitor, pause / resume / force submit, integrity report + PDF, grading, Excel, analytics, publish / withdraw results, assignments + AI grading + approve, plagiarism
- [x] Admin: users, departments, courses, exams, audit logs, security policy with ban lists, reset attempts, purge violations
- [x] `examguard-client.js` connected on the exam page
