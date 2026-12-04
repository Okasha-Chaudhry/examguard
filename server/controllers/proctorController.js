// Teacher controls during an exam: block / resume a student, submit for them, and attendance
const { query, queryOne } = require('../config/db');
const { submitAttempt } = require('../services/grading');
const { sendToTeacher, sendToStudent } = require('../socket');
const { httpError, getMyExam, getTeacherAttempt, addAuditLog } = require('../utils/helpers');

// ---------- Block / resume ----------

// Pause one student's exam: { reason }. Their timer stops until resumed.
async function blockAttempt(req, res) {
  const { attempt } = await getTeacherAttempt(req.user, req.params.id);
  const reason = String(req.body.reason || '').trim() || 'Paused by your teacher';

  const blocked = await queryOne(
    `UPDATE attempts SET status = 'blocked', blocked_at = now(), block_reason = $1
     WHERE id = $2 AND status = 'in_progress' AND ends_at > now() RETURNING *`,
    [reason, attempt.id],
  );
  if (!blocked) throw httpError(409, 'Only a running exam can be blocked');

  sendToStudent(attempt.id, 'attempt:blocked', { reason });
  sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'blocked', reason });
  await addAuditLog(req.user, `blocked attempt ${attempt.id}: ${reason}`);
  res.json({ attemptId: blocked.id, status: blocked.status, blockReason: blocked.blockReason });
}

// Let the student continue. They get back the time they lost, but never past the exam closing time.
async function resumeAttempt(req, res) {
  const { attempt, exam } = await getTeacherAttempt(req.user, req.params.id);
  if (new Date() >= exam.closesAt) throw httpError(409, 'The exam has closed. Submit this attempt instead.');

  const resumed = await queryOne(
    `UPDATE attempts SET status = 'in_progress',
       ends_at = LEAST(ends_at + (now() - blocked_at), $1),
       blocked_at = NULL, block_reason = NULL
     WHERE id = $2 AND status = 'blocked' RETURNING *`,
    [exam.closesAt, attempt.id],
  );
  if (!resumed) throw httpError(409, 'This exam is not blocked');

  sendToStudent(attempt.id, 'attempt:resumed', { endsAt: resumed.endsAt });
  sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'active' });
  await addAuditLog(req.user, `resumed attempt ${attempt.id}`);
  res.json({ attemptId: resumed.id, status: resumed.status, endsAt: resumed.endsAt });
}

// Teacher submits the exam for the student (running or blocked)
async function forceSubmit(req, res) {
  const { attempt } = await getTeacherAttempt(req.user, req.params.id);
  if (attempt.status === 'submitted') throw httpError(409, 'This attempt is already submitted');

  const result = await submitAttempt(attempt.id, 'teacher');
  await addAuditLog(req.user, `submitted attempt ${attempt.id} for the student`);
  res.json({ attemptId: result.id, status: result.status, totalScore: result.totalScore });
}

// ---------- Attendance ----------

// Every student of the course, with present: true / false
async function getAttendance(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const students = await query(
    `SELECT u.id, u.name, u.roll_no, (a.student_id IS NOT NULL) AS present, a.marked_at
     FROM enrollments e
     JOIN users u ON u.id = e.user_id
     LEFT JOIN exam_attendance a ON a.exam_id = $1 AND a.student_id = u.id
     WHERE e.course_id = $2
     ORDER BY u.roll_no`,
    [exam.id, exam.courseId],
  );
  res.json({ attendanceRequired: exam.attendanceRequired, students });
}

// Mark students present or absent: { studentIds: [1, 2], present: true }
async function setAttendance(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const { studentIds, present } = req.body;
  if (!Array.isArray(studentIds) || !studentIds.every(Number.isInteger)) {
    throw httpError(400, 'studentIds must be a list of student ids');
  }
  if (typeof present !== 'boolean') throw httpError(400, 'present must be true or false');

  if (present) {
    // Only students enrolled in this course are added. ANY($3) means "is in this list"
    await query(
      `INSERT INTO exam_attendance (exam_id, student_id, marked_by)
       SELECT $1, e.user_id, $4 FROM enrollments e
       WHERE e.course_id = $2 AND e.user_id = ANY($3::int[])
       ON CONFLICT (exam_id, student_id) DO NOTHING`,
      [exam.id, exam.courseId, studentIds, req.user.id],
    );
  } else {
    await query('DELETE FROM exam_attendance WHERE exam_id = $1 AND student_id = ANY($2::int[])', [exam.id, studentIds]);
  }

  await addAuditLog(req.user, `marked ${studentIds.length} student(s) ${present ? 'present' : 'absent'} for exam ${exam.title}`);
  return getAttendance(req, res);
}

module.exports = { blockAttempt, resumeAttempt, forceSubmit, getAttendance, setAttendance };
