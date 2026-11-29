// Small functions used by many controllers
const Course = require('../models/Course');
const Exam = require('../models/Exam');
const Setting = require('../models/Setting');
const AuditLog = require('../models/AuditLog');

// Make an error with a status code, e.g. throw httpError(404, 'Exam not found')
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Get a course only if this teacher owns it (admin can open any course)
async function getMyCourse(user, courseId) {
  const course = await Course.findById(courseId);
  if (!course) throw httpError(404, 'Course not found');
  if (user.role !== 'admin' && String(course.teacherId) !== String(user._id)) {
    throw httpError(403, 'This is not your course');
  }
  return course;
}

// Get an exam only if it belongs to this teacher's course
async function getMyExam(user, examId) {
  const exam = await Exam.findById(examId);
  if (!exam) throw httpError(404, 'Exam not found');
  await getMyCourse(user, exam.courseId);
  return exam;
}

// Read the security policy, creating it with default values the first time
async function getPolicy() {
  let policy = await Setting.findOne({ key: 'global' });
  if (!policy) policy = await Setting.create({});
  return policy;
}

function getRiskLevel(score, policy) {
  if (score >= policy.highRiskScore) return 'high';
  if (score >= policy.mediumRiskScore) return 'medium';
  return 'low';
}

async function addAuditLog(user, action) {
  await AuditLog.create({ userId: user._id, action });
}

module.exports = { httpError, getMyCourse, getMyExam, getPolicy, getRiskLevel, addAuditLog };
