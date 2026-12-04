// Small functions used by many controllers
const { query, queryOne } = require('../config/db');
const { VIOLATION_WEIGHTS } = require('./constants');

// Make an error with a status code, e.g. throw httpError(404, 'Exam not found')
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Get a course only if this teacher owns it (admin can open any course)
async function getMyCourse(user, courseId) {
  const course = await queryOne('SELECT * FROM courses WHERE id = $1', [courseId]);
  if (!course) throw httpError(404, 'Course not found');
  if (user.role !== 'admin' && course.teacherId !== user.id) {
    throw httpError(403, 'This is not your course');
  }
  return course;
}

// Get an exam only if it belongs to this teacher's course
async function getMyExam(user, examId) {
  const exam = await queryOne('SELECT * FROM exams WHERE id = $1', [examId]);
  if (!exam) throw httpError(404, 'Exam not found');
  await getMyCourse(user, exam.courseId);
  return exam;
}

// Is this student in this course?
async function isEnrolled(userId, courseId) {
  const row = await queryOne('SELECT id FROM enrollments WHERE user_id = $1 AND course_id = $2', [userId, courseId]);
  return row !== null;
}

// Read the security policy, creating it with default values the first time
async function getPolicy() {
  await query(
    `INSERT INTO settings (key, violation_weights) VALUES ('global', $1)
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify(VIOLATION_WEIGHTS)],
  );
  return queryOne("SELECT * FROM settings WHERE key = 'global'");
}

function getRiskLevel(score, policy) {
  if (score >= policy.highRiskScore) return 'high';
  if (score >= policy.mediumRiskScore) return 'medium';
  return 'low';
}

async function addAuditLog(user, action) {
  await query('INSERT INTO audit_logs (user_id, action) VALUES ($1, $2)', [user.id, action]);
}

module.exports = { httpError, getMyCourse, getMyExam, isEnrolled, getPolicy, getRiskLevel, addAuditLog };
