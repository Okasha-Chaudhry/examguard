# ExamGuard: Online Exam Proctoring System (Backend)

Full Stack Web Development Lab (CS-301L), Fall 2026, Deliverable 3

| Roll No | Member | Role |
|---|---|---|
| 241810 | Muhammad Okasha | Backend Lead (Deliverable 3 backend) |
| 241828 | Shahrukh Kaleem | Frontend Lead |
| 241855 | Afroz Khattak | Monitoring Lead |

**Stack:** Node.js, Express, MongoDB (Mongoose), Socket.io, node-cron, JWT, bcrypt, Cloudinary (optional), ExcelJS, PDFKit

## Run it

Requires Node.js 20 or newer.

```bash
cd server
npm install
npm run setup      # creates .env with a random JWT secret
npm run db         # terminal 1: local MongoDB (first run downloads it, needs internet)
npm run seed       # terminal 2: demo data
npm start          # terminal 2: API on http://localhost:5000
npm test           # end-to-end tests on a temporary database
npm run loadtest   # 100-student timing test (see below)
```

Demo logins (password `Password123`): `admin@examguard.test`, `teacher@examguard.test`, `student@examguard.test`.
Join code: `FSWD26`.

**MongoDB Atlas:** put your `mongodb+srv://...` string in `MONGODB_URI` in `server/.env` and skip `npm run db`.

**Cloudinary:** fill the three `CLOUDINARY_*` values in `.env`. If they are empty, snapshots are saved in `server/uploads`.

## Structure

```
server/src
  config/        environment and database connection
  shared/        constants (violation weights, roles) and utilities
  models/        13 Mongoose collections
  middleware/    JWT authentication, role checks, errors
  services/      paper generator, grading, violations, cron, storage, exports
  controllers/   request handlers
  routes/        REST routes
  sockets/       Socket.io live monitoring
```

Collections: users, departments, courses, enrollments, question_banks, questions, exams, attempts, answers, violations, snapshots, audit_logs, and settings (added after Deliverable 2 for the global security policy).

## REST API (base path `/api`)

Send `Authorization: Bearer <token>` (or the HTTP-only cookie set at login) on everything except health, register, login and logout.

| Method | Path | Role | Body |
|---|---|---|---|
| GET | /health | public | |
| POST | /auth/register | public (student) | name, email, password, rollNo |
| POST | /auth/login | public | email, password |
| POST | /auth/logout | public | |
| GET | /auth/me | any | |
| GET, POST | /admin/users | admin | name, email, password, role |
| PATCH, DELETE | /admin/users/:id | admin | DELETE deactivates |
| GET, POST | /admin/departments | admin | name, code |
| PATCH | /admin/departments/:id | admin | |
| GET | /admin/courses, /admin/audit-logs | admin | |
| GET, PATCH | /admin/security-policy | admin | violationWeights, riskThresholds {medium, high}, defaultMaxViolations |
| GET | /courses | any | |
| POST | /courses | teacher | title, code |
| POST | /courses/join | student | joinCode |
| GET | /courses/:id/roster | teacher, admin | |
| GET | /banks?courseId= | teacher, admin | |
| POST | /banks | teacher, admin | courseId, name |
| PATCH, DELETE | /banks/:id | teacher, admin | name |
| GET, POST | /banks/:id/questions | teacher, admin | type, text, topic, difficulty, options, correctAnswer, marks |
| PATCH, DELETE | /questions/:id | teacher, admin | |
| GET | /exams | any | staff add ?courseId= |
| POST | /exams | teacher, admin | courseId, bankId, title, durationMin, opensAt, closesAt, maxViolations, distribution |
| PATCH | /exams/:id | teacher, admin | locked once a student starts |
| POST | /exams/:id/publish | teacher, admin | |
| POST | /exams/:examId/attempts | student | start or resume |
| GET | /attempts/:id | student | |
| POST | /attempts/:id/autosave | student | answers [{questionId, response}], currentQuestion |
| POST | /attempts/:id/submit | student | |
| POST | /attempts/:id/violations | student | type |
| POST | /violation | student | attemptId, type |
| POST | /attempts/:id/snapshots | student | image (base64 data URL), violationId |
| GET | /exams/:id/monitor, /exams/:id/violations | teacher, admin | |
| GET | /attempts/:id/report, /attempts/:id/report.pdf | teacher, admin | |
| PATCH | /attempts/:id/grade | teacher, admin | grades [{questionId, marks, feedback}] |
| PATCH | /attempts/:id/risk | teacher, admin | level, note |
| POST | /exams/:id/publish-results | teacher, admin | |
| GET | /exams/:id/export.xlsx | teacher, admin | |
| GET | /snapshots/:id/image | teacher, admin | local storage only |
| GET | /results/me | student | |

Violation types: `tab_switch`, `window_blur`, `fullscreen_exit`, `copy_paste`, `right_click`, `camera_off`.

## Socket.io events

Connect with `io(url, { auth: { token } })`.

| Direction | Event | Meaning |
|---|---|---|
| teacher to server | `monitor:join` (examId) | subscribe to an exam |
| student to server | `attempt:join` (attemptId) | mark presence |
| server to teacher | `violation` | new violation, count and risk level |
| server to teacher | `attempt:status` | active, disconnected or submitted |
| server to teacher | `attempt:progress` | current question |
| server to teacher | `snapshot` | new webcam snapshot |
| server to student | `attempt:submitted` | attempt was closed |

## Requirement coverage

| Requirement | Backend implementation |
|---|---|
| US-01 Authentication | bcrypt (cost 10), JWT, 401 on bad credentials, role checks |
| US-02 Courses | 6-character join code, self-enrollment |
| US-03 Question bank | CRUD for MCQ, True/False, Short Answer; answers hidden from students |
| US-04 Randomized exams | random sampling per topic/difficulty, shuffled options |
| US-05 Server timer | startedAt and endsAt set by the server |
| US-06 Auto-save, resume | upsert per question; restart returns saved answers |
| US-07 Violations | weighted logs, auto-submit at the limit |
| US-08 Snapshots | Cloudinary or local storage (capture timing belongs to the frontend) |
| US-09 Live monitor | monitor endpoint and Socket.io events |
| US-10 Reports, grading | auto and manual grading, PDF and Excel export |
| NFR-02 Security | role-based access, no correct answers in student responses |
| NFR-03 Resilience | node-cron sweep every 30 seconds |
| NFR-04 Single attempt | unique index on { examId, studentId } |

## Load test (NFR-01)

`npm run loadtest` simulates 100 students. It uses a temporary database `examguard_loadtest` on the server in
`MONGODB_URI` and drops it afterwards. Load generator and API ran on the same laptop (29 November 2026).
Each auto-save sends 10 answers, one of them changed.

| Measurement | Target | Local MongoDB (median / p95) | Atlas free cluster (median / p95) |
|---|---|---|---|
| Auto-save, one student only | 200 ms | 13 / 30 ms | 281 / 301 ms |
| Auto-save, 100 students spread over 5 s | 200 ms | 12 / 28 ms | 333 / 1298 ms |
| Auto-save, 100 at the same instant | 200 ms | 748 / 764 ms | 3852 / 4885 ms |
| Violation to teacher, 100 students over 5 s | 500 ms | 18 / 37 ms | 685 / 1107 ms |

**NFR-01 is met with a local database except when all 100 save at the same instant. It is not met with the
Atlas free cluster from this laptop.** Likely causes are network distance and free-tier limits; a paid cluster
with the API hosted in the same region has not been tested.

## Not yet covered

- NFR-01 on Atlas, as shown above.
- Cloudinary image links are public to anyone who has the link.
- React frontend (including violation detection and webcam capture) and the Electron lockdown app are later work.
