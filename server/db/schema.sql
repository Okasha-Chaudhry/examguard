-- ExamGuard database (PostgreSQL)
-- This file runs every time the server starts. "IF NOT EXISTS" means old data is kept.
-- Column names use snake_case. config/db.js turns them into camelCase for the API.

CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, -- hashed with bcrypt, never the real password
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('admin', 'teacher', 'student')),
  roll_no TEXT,
  department_id INTEGER REFERENCES departments(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  token_version INTEGER NOT NULL DEFAULT 0, -- +1 on logout or password change: older login tokens stop working
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS courses (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  code TEXT NOT NULL,
  join_code TEXT NOT NULL UNIQUE, -- 6 characters, given to students
  teacher_id INTEGER NOT NULL REFERENCES users(id),
  department_id INTEGER REFERENCES departments(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Which student is in which course. A student can join a course only once.
CREATE TABLE IF NOT EXISTS enrollments (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, course_id)
);

CREATE TABLE IF NOT EXISTS question_banks (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id),
  name TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS questions (
  id SERIAL PRIMARY KEY,
  bank_id INTEGER NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('mcq', 'true_false', 'short_answer')),
  text TEXT NOT NULL,
  topic TEXT NOT NULL, -- saved in lowercase
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  options TEXT[] NOT NULL DEFAULT '{}',
  correct_answer TEXT, -- empty for short answers, the teacher marks them
  marks INTEGER NOT NULL DEFAULT 1 CHECK (marks >= 0)
);

CREATE TABLE IF NOT EXISTS exams (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id),
  bank_id INTEGER NOT NULL REFERENCES question_banks(id), -- a bank used in an exam cannot be deleted
  title TEXT NOT NULL,
  duration_min INTEGER NOT NULL CHECK (duration_min >= 1),
  opens_at TIMESTAMPTZ NOT NULL,
  closes_at TIMESTAMPTZ NOT NULL,
  max_violations INTEGER NOT NULL DEFAULT 5 CHECK (max_violations >= 1),
  attendance_required BOOLEAN NOT NULL DEFAULT FALSE, -- only students marked present can start and submit
  -- browser = any browser, extension = ExamGuard Chrome extension (or the app), desktop = ExamGuard app only
  required_client TEXT NOT NULL DEFAULT 'browser' CHECK (required_client IN ('browser', 'extension', 'desktop')),
  -- Paper rules, e.g. [{ "type": "mcq", "topic": "react", "count": 3 }]
  distribution JSONB NOT NULL DEFAULT '[]',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  results_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (closes_at > opens_at)
);

-- One student's attempt of one exam (NFR-04: only one attempt per exam)
CREATE TABLE IF NOT EXISTS attempts (
  id SERIAL PRIMARY KEY,
  exam_id INTEGER NOT NULL REFERENCES exams(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  -- A copy of the questions, so later edits to the bank do not change this paper.
  -- [{ questionId, type, text, options, correctAnswer, marks }]
  paper JSONB NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL, -- decided by the server
  -- blocked = paused by the teacher. The timer does not run while blocked.
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'blocked', 'submitted')),
  submit_reason TEXT, -- manual, time_expired, violation_limit, teacher or exam_closed
  blocked_at TIMESTAMPTZ,
  block_reason TEXT,
  last_seen_at TIMESTAMPTZ, -- last time the student's exam page contacted the server
  client TEXT, -- browser, extension or desktop: what the student started the exam in
  current_question INTEGER NOT NULL DEFAULT 0,
  violation_count INTEGER NOT NULL DEFAULT 0,
  risk_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  risk_override TEXT CHECK (risk_override IN ('low', 'medium', 'high')), -- set by the teacher
  objective_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  manual_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  max_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  grading_complete BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (exam_id, student_id)
);

-- Only one answer per question in an attempt.
-- question_id has no foreign key: the paper is a copy, the question may be deleted later.
CREATE TABLE IF NOT EXISTS answers (
  id SERIAL PRIMARY KEY,
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL,
  response TEXT NOT NULL DEFAULT '',
  awarded_marks DOUBLE PRECISION,
  feedback TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);

CREATE TABLE IF NOT EXISTS violations (
  id SERIAL PRIMARY KEY,
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  type TEXT NOT NULL, -- tab_switch, copy_paste ...
  detail TEXT, -- evidence, e.g. "ChatGPT.exe" or "chatgpt.com"
  weight DOUBLE PRECISION NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS snapshots (
  id SERIAL PRIMARY KEY,
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  violation_id INTEGER REFERENCES violations(id),
  image_url TEXT NOT NULL, -- Cloudinary link
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Record of important actions, shown to the admin
CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, -- the log stays if the user is deleted
  action TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Global security policy. There is only one row, with key = 'global'.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY DEFAULT 'global',
  violation_weights JSONB NOT NULL, -- e.g. { "tab_switch": 5, "copy_paste": 4 }
  medium_risk_score DOUBLE PRECISION NOT NULL DEFAULT 6 CHECK (medium_risk_score >= 1),
  high_risk_score DOUBLE PRECISION NOT NULL DEFAULT 15 CHECK (high_risk_score >= 1),
  default_max_violations INTEGER NOT NULL DEFAULT 5 CHECK (default_max_violations >= 1),
  banned_apps JSONB, -- program names the desktop app closes. NULL = the default list
  banned_sites JSONB, -- websites the extension blocks. NULL = the default list
  close_banned_apps BOOLEAN NOT NULL DEFAULT TRUE -- false = only report banned apps, do not close them
);

-- An assignment the teacher gives to a course. Students submit text answers.
CREATE TABLE IF NOT EXISTS assignments (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL, -- the question / task
  rubric TEXT, -- how to give marks, the AI grader follows this
  max_marks DOUBLE PRECISION NOT NULL CHECK (max_marks >= 1),
  due_at TIMESTAMPTZ NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  results_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One student's answer to an assignment.
-- Flow: submitted -> ai_graded (AI gives score + reason) -> approved (teacher confirms the marks)
CREATE TABLE IF NOT EXISTS submissions (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  -- (3) = milliseconds, same as a JavaScript Date, so the code can compare it exactly
  submitted_at TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'ai_graded', 'approved')),
  ai_score DOUBLE PRECISION, -- filled by the AI grader, the student never sees it directly
  ai_reason TEXT,
  ai_error TEXT, -- set if the AI call failed, so the teacher can retry
  final_score DOUBLE PRECISION, -- filled when the teacher approves. Only these marks count.
  feedback TEXT,
  approved_by INTEGER REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  UNIQUE (assignment_id, student_id)
);

-- Students the teacher marked as present in the lab for one exam
CREATE TABLE IF NOT EXISTS exam_attendance (
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  marked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  marked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (exam_id, student_id)
);

-- News the teacher posts to a course (shown on the student's course page)
CREATE TABLE IF NOT EXISTS announcements (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ
);

-- ---------------------------------------------------------------------------
-- Updates for databases made with an older version of this file.
-- CREATE TABLE IF NOT EXISTS does not add new columns to a table that exists,
-- so they are added here. Running these again changes nothing.
-- ---------------------------------------------------------------------------
ALTER TABLE exams ADD COLUMN IF NOT EXISTS attendance_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS block_reason TEXT;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
ALTER TABLE attempts DROP CONSTRAINT IF EXISTS attempts_status_check;
ALTER TABLE attempts ADD CONSTRAINT attempts_status_check CHECK (status IN ('in_progress', 'blocked', 'submitted'));
ALTER TABLE exams ADD COLUMN IF NOT EXISTS required_client TEXT NOT NULL DEFAULT 'browser'
  CHECK (required_client IN ('browser', 'extension', 'desktop'));
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS client TEXT;
ALTER TABLE violations ADD COLUMN IF NOT EXISTS detail TEXT;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS banned_apps JSONB;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS banned_sites JSONB;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS close_banned_apps BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

-- Final version: features from the proposal
ALTER TABLE courses ADD COLUMN IF NOT EXISTS semester TEXT;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE; -- hidden from students
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS section TEXT;
-- Anti-cheating rules of the exam builder
ALTER TABLE exams ADD COLUMN IF NOT EXISTS shuffle BOOLEAN NOT NULL DEFAULT TRUE; -- shuffle questions and options
ALTER TABLE exams ADD COLUMN IF NOT EXISTS webcam_required BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS fullscreen_required BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS block_clipboard BOOLEAN NOT NULL DEFAULT TRUE;
-- "Lockdown on submit only": copy/paste, right-click and DevTools keys are logged but not blocked
ALTER TABLE exams ADD COLUMN IF NOT EXISTS log_only BOOLEAN NOT NULL DEFAULT FALSE;

-- Forgot password: one-time reset links (only a hash of the token is stored), valid for 30 minutes
CREATE TABLE IF NOT EXISTS password_resets (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE exams ADD COLUMN IF NOT EXISTS results_published_at TIMESTAMPTZ;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS offline_reported BOOLEAN NOT NULL DEFAULT FALSE; -- long_disconnect already logged
-- Review of the evidence by the teacher
ALTER TABLE violations ADD COLUMN IF NOT EXISTS question_no INTEGER; -- question the student was on (1 = first)
ALTER TABLE violations ADD COLUMN IF NOT EXISTS reviewed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE violations ADD COLUMN IF NOT EXISTS dismissed BOOLEAN NOT NULL DEFAULT FALSE; -- false flag: weight removed from the risk score
ALTER TABLE snapshots ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'interval'; -- interval or violation
ALTER TABLE snapshots ADD COLUMN IF NOT EXISTS flagged BOOLEAN NOT NULL DEFAULT FALSE; -- marked suspicious by the teacher
ALTER TABLE snapshots ADD COLUMN IF NOT EXISTS storage_id TEXT; -- Cloudinary public id or local file name, used to delete it
