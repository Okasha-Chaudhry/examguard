// US-04 exam builder, US-09 live monitor
const Exam = require('../models/Exam');
const QuestionBank = require('../models/QuestionBank');
const Attempt = require('../models/Attempt');
const Enrollment = require('../models/Enrollment');
const generatePaper = require('../services/paperGenerator');
const { httpError, getMyCourse, getMyExam, getPolicy, getRiskLevel, addAuditLog } = require('../utils/helpers');

const EXAM_FIELDS = ['title', 'bankId', 'durationMin', 'opensAt', 'closesAt', 'maxViolations', 'distribution'];

// Rules that apply both when creating and updating an exam
async function checkExam(exam) {
  const bank = await QuestionBank.findById(exam.bankId);
  if (!bank || String(bank.courseId) !== String(exam.courseId)) {
    throw httpError(400, 'Choose a question bank of this course');
  }
  if (exam.closesAt <= exam.opensAt) throw httpError(400, 'closesAt must be after opensAt');
  if (exam.distribution.length === 0) throw httpError(400, 'distribution is required');
}

async function createExam(req, res) {
  const course = await getMyCourse(req.user, req.body.courseId);
  const policy = await getPolicy();

  const exam = new Exam({ courseId: course._id, maxViolations: policy.defaultMaxViolations });
  for (const field of EXAM_FIELDS) {
    if (req.body[field] !== undefined) exam[field] = req.body[field];
  }
  await exam.validate();
  await checkExam(exam);
  await exam.save();

  await addAuditLog(req.user, `created exam ${exam.title}`);
  res.status(201).json(exam);
}

async function updateExam(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const started = await Attempt.findOne({ examId: exam._id });
  if (started) throw httpError(409, 'Students have already started this exam');

  for (const field of EXAM_FIELDS) {
    if (req.body[field] !== undefined) exam[field] = req.body[field];
  }
  await exam.validate();
  await checkExam(exam);
  if (exam.isPublished) await generatePaper(exam); // make sure enough questions exist
  await exam.save();
  res.json(exam);
}

// Students can only see an exam after it is published
async function publishExam(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  await generatePaper(exam); // gives an error if the bank does not have enough questions
  exam.isPublished = true;
  await exam.save();
  await addAuditLog(req.user, `published exam ${exam.title}`);
  res.json(exam);
}

async function getExams(req, res) {
  if (req.user.role !== 'student') {
    const course = await getMyCourse(req.user, req.query.courseId);
    return res.json(await Exam.find({ courseId: course._id }));
  }

  // Student: published exams of the joined courses
  const courseIds = await Enrollment.find({ userId: req.user._id }).distinct('courseId');
  const exams = await Exam.find({ courseId: { $in: courseIds }, isPublished: true })
    .select('title courseId durationMin opensAt closesAt maxViolations');
  res.json(exams);
}

// Current state of every student. Later changes arrive through Socket.io
async function getMonitor(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const policy = await getPolicy();
  const attempts = await Attempt.find({ examId: exam._id }).populate('studentId', 'name rollNo');

  const students = attempts.map((attempt) => ({
    attemptId: attempt._id,
    student: attempt.studentId,
    status: attempt.status,
    currentQuestion: attempt.currentQuestion,
    violationCount: attempt.violationCount,
    riskScore: attempt.riskScore,
    riskLevel: attempt.riskOverride || getRiskLevel(attempt.riskScore, policy),
  }));
  res.json({ exam: exam.title, students });
}

async function publishResults(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const pending = await Attempt.findOne({ examId: exam._id, gradingComplete: false });
  if (pending) throw httpError(409, 'Some attempts are still running or not fully graded');

  exam.resultsPublished = true;
  await exam.save();
  await addAuditLog(req.user, `published results of ${exam.title}`);
  res.json(exam);
}

module.exports = { createExam, updateExam, publishExam, getExams, getMonitor, publishResults };
