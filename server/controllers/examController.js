// US-04 exam builder, US-09 live monitor
const { query, queryOne } = require('../config/db');
const generatePaper = require('../services/paperGenerator');
const {
  httpError, getMyCourse, getMyExam, getPolicy, getRiskLevel, isOnline, addAuditLog,
} = require('../utils/helpers');
const { CLIENT_KINDS } = require('../utils/constants');

const EXAM_FIELDS = [
  'title', 'bankId', 'durationMin', 'opensAt', 'closesAt', 'maxViolations', 'distribution', 'attendanceRequired',
  'requiredClient',
];

// Check every field before saving. Gives back a clean copy of the exam.
async function checkExam(exam) {
  if (!exam.title) throw httpError(400, 'title is required');
  if (!Number.isInteger(exam.durationMin) || exam.durationMin < 1) throw httpError(400, 'durationMin must be a whole number of at least 1');
  if (!Number.isInteger(exam.maxViolations) || exam.maxViolations < 1) throw httpError(400, 'maxViolations must be a whole number of at least 1');
  if (typeof exam.attendanceRequired !== 'boolean') throw httpError(400, 'attendanceRequired must be true or false');
  if (!CLIENT_KINDS.includes(exam.requiredClient)) throw httpError(400, 'requiredClient must be browser, extension or desktop');

  const opensAt = new Date(exam.opensAt);
  const closesAt = new Date(exam.closesAt);
  if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) throw httpError(400, 'opensAt and closesAt must be dates');
  if (closesAt <= opensAt) throw httpError(400, 'closesAt must be after opensAt');

  // Each rule: { topic?, difficulty?, type?, count }
  if (!Array.isArray(exam.distribution) || exam.distribution.length === 0) throw httpError(400, 'distribution is required');
  const distribution = exam.distribution.map((rule) => {
    if (!Number.isInteger(rule.count) || rule.count < 1) throw httpError(400, 'Every rule needs a count of at least 1');
    return {
      topic: rule.topic ? String(rule.topic).trim().toLowerCase() : undefined,
      difficulty: rule.difficulty || undefined,
      type: rule.type || undefined,
      count: rule.count,
    };
  });

  const bank = await queryOne('SELECT * FROM question_banks WHERE id = $1', [exam.bankId]);
  if (!bank || bank.courseId !== exam.courseId) throw httpError(400, 'Choose a question bank of this course');

  return { ...exam, opensAt, closesAt, distribution };
}

async function createExam(req, res) {
  const course = await getMyCourse(req.user, req.body.courseId);
  const policy = await getPolicy();

  let exam = {
    courseId: course.id, maxViolations: policy.defaultMaxViolations, attendanceRequired: false, requiredClient: 'browser',
  };
  for (const field of EXAM_FIELDS) {
    if (req.body[field] !== undefined) exam[field] = req.body[field];
  }
  exam = await checkExam(exam);

  const saved = await queryOne(
    `INSERT INTO exams (course_id, bank_id, title, duration_min, opens_at, closes_at, max_violations, distribution,
       attendance_required, required_client)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [exam.courseId, exam.bankId, exam.title, exam.durationMin, exam.opensAt, exam.closesAt,
      exam.maxViolations, JSON.stringify(exam.distribution), exam.attendanceRequired, exam.requiredClient],
  );
  await addAuditLog(req.user, `created exam ${saved.title}`);
  res.status(201).json(saved);
}

async function updateExam(req, res) {
  let exam = await getMyExam(req.user, req.params.id);
  const started = await queryOne('SELECT id FROM attempts WHERE exam_id = $1 LIMIT 1', [exam.id]);

  // After students started, only attendance and the closing time can change (e.g. keep the exam open longer)
  if (started) {
    const changed = EXAM_FIELDS.filter((field) => req.body[field] !== undefined);
    if (changed.some((field) => !['attendanceRequired', 'closesAt'].includes(field))) {
      throw httpError(409, 'Students have already started this exam. Only attendanceRequired and closesAt can be changed.');
    }
  }

  for (const field of EXAM_FIELDS) {
    if (req.body[field] !== undefined) exam[field] = req.body[field];
  }
  exam = await checkExam(exam);
  if (exam.isPublished) await generatePaper(exam); // make sure enough questions exist

  const saved = await queryOne(
    `UPDATE exams SET bank_id = $1, title = $2, duration_min = $3, opens_at = $4, closes_at = $5,
       max_violations = $6, distribution = $7, attendance_required = $8, required_client = $9
     WHERE id = $10 RETURNING *`,
    [exam.bankId, exam.title, exam.durationMin, exam.opensAt, exam.closesAt,
      exam.maxViolations, JSON.stringify(exam.distribution), exam.attendanceRequired, exam.requiredClient, exam.id],
  );
  res.json(saved);
}

// Only an exam nobody has started can be deleted
async function deleteExam(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const started = await queryOne('SELECT id FROM attempts WHERE exam_id = $1 LIMIT 1', [exam.id]);
  if (started) throw httpError(409, 'Students have already started this exam');

  await query('DELETE FROM exams WHERE id = $1', [exam.id]);
  await addAuditLog(req.user, `deleted exam ${exam.title}`);
  res.json({ message: 'Exam deleted' });
}

// Students can only see an exam after it is published
async function publishExam(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  await generatePaper(exam); // gives an error if the bank does not have enough questions
  const saved = await queryOne('UPDATE exams SET is_published = TRUE WHERE id = $1 RETURNING *', [exam.id]);
  await addAuditLog(req.user, `published exam ${exam.title}`);
  res.json(saved);
}

async function getExams(req, res) {
  if (req.user.role !== 'student') {
    const course = await getMyCourse(req.user, req.query.courseId);
    return res.json(await query('SELECT * FROM exams WHERE course_id = $1 ORDER BY opens_at', [course.id]));
  }

  // Student: published exams of the joined courses
  const exams = await query(
    `SELECT e.id, e.title, e.course_id, e.duration_min, e.opens_at, e.closes_at, e.max_violations,
       e.attendance_required, e.required_client
     FROM exams e JOIN enrollments en ON en.course_id = e.course_id
     WHERE en.user_id = $1 AND e.is_published = TRUE
     ORDER BY e.opens_at`,
    [req.user.id],
  );
  res.json(exams);
}

// Current state of every student. Later changes arrive through Socket.io
async function getMonitor(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const policy = await getPolicy();
  const attempts = await query(
    `SELECT a.*, u.name AS student_name, u.roll_no AS student_roll_no,
       (p.student_id IS NOT NULL) AS marked_present
     FROM attempts a JOIN users u ON u.id = a.student_id
     LEFT JOIN exam_attendance p ON p.exam_id = a.exam_id AND p.student_id = a.student_id
     WHERE a.exam_id = $1 ORDER BY u.roll_no`,
    [exam.id],
  );

  const students = attempts.map((attempt) => ({
    attemptId: attempt.id,
    student: { id: attempt.studentId, name: attempt.studentName, rollNo: attempt.studentRollNo },
    status: attempt.status, // in_progress, blocked or submitted
    blockReason: attempt.blockReason,
    online: attempt.status !== 'submitted' && isOnline(attempt), // exam page is open right now
    lastSeenAt: attempt.lastSeenAt,
    markedPresent: attempt.markedPresent,
    client: attempt.client, // browser, extension or desktop
    endsAt: attempt.endsAt,
    currentQuestion: attempt.currentQuestion,
    violationCount: attempt.violationCount,
    riskScore: attempt.riskScore,
    riskLevel: attempt.riskOverride || getRiskLevel(attempt.riskScore, policy),
  }));
  res.json({ exam: exam.title, attendanceRequired: exam.attendanceRequired, requiredClient: exam.requiredClient, students });
}

async function publishResults(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const pending = await queryOne('SELECT id FROM attempts WHERE exam_id = $1 AND grading_complete = FALSE LIMIT 1', [exam.id]);
  if (pending) throw httpError(409, 'Some attempts are still running or not fully graded');

  const saved = await queryOne('UPDATE exams SET results_published = TRUE WHERE id = $1 RETURNING *', [exam.id]);
  await addAuditLog(req.user, `published results of ${exam.title}`);
  res.json(saved);
}

module.exports = { createExam, updateExam, deleteExam, publishExam, getExams, getMonitor, publishResults };
