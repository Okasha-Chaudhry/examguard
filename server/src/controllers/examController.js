const { Exam, QuestionBank, Attempt, Enrollment, Violation } = require('../models');
const { ApiError, pick, requireStrings, findOr404 } = require('../shared/utils');
const { riskLevel } = require('../shared/constants');
const { ownedCourse, ownedExam } = require('../services/access');
const { generatePaper } = require('../services/paperGen');
const { resultsWorkbook } = require('../services/reportExport');
const audit = require('../services/audit');
const { getPolicy } = require('../services/policy');

const FIELDS = ['title', 'bankId', 'durationMin', 'opensAt', 'closesAt', 'maxViolations', 'requireWebcam', 'distribution'];

async function assertBankInCourse(bankId, courseId) {
  const bank = await findOr404(QuestionBank, bankId, 'Question bank');
  if (String(bank.courseId) !== String(courseId)) throw new ApiError(400, 'Question bank belongs to another course');
}

exports.create = async (req, res) => {
  requireStrings(req.body, ['courseId', 'bankId', 'title']);
  const course = await ownedCourse(req.user, req.body.courseId);
  await assertBankInCourse(req.body.bankId, course._id);
  const { defaultMaxViolations } = await getPolicy();
  const exam = await Exam.create({
    maxViolations: defaultMaxViolations, ...pick(req.body, FIELDS), courseId: course._id, createdBy: req.user._id,
  });
  await audit(req.user, 'exam.create', exam._id);
  res.status(201).json(exam);
};

exports.update = async (req, res) => {
  const exam = await ownedExam(req.user, req.params.id);
  if (await Attempt.exists({ examId: exam._id })) throw new ApiError(409, 'Students have already started this exam');
  const changes = pick(req.body, FIELDS);
  if (changes.bankId) await assertBankInCourse(changes.bankId, exam.courseId);
  exam.set(changes);
  if (exam.isPublished) await generatePaper(exam); // keep a published exam generatable
  res.json(await exam.save());
};

exports.publish = async (req, res) => {
  const exam = await ownedExam(req.user, req.params.id);
  await generatePaper(exam); // fails early if the bank cannot satisfy the distribution
  exam.isPublished = true;
  await exam.save();
  await audit(req.user, 'exam.publish', exam._id);
  res.json(exam);
};

exports.list = async (req, res) => {
  if (req.user.role === 'student') {
    const courseIds = await Enrollment.find({ userId: req.user._id }).distinct('courseId');
    const exams = await Exam.find({ courseId: { $in: courseIds }, isPublished: true })
      .select('courseId title durationMin opensAt closesAt maxViolations requireWebcam')
      .lean();
    const attempts = await Attempt.find({ studentId: req.user._id }).select('examId status').lean();
    const status = new Map(attempts.map((a) => [String(a.examId), a.status]));
    return res.json(exams.map((e) => ({ ...e, attemptStatus: status.get(String(e._id)) || 'not_started' })));
  }
  const course = await ownedCourse(req.user, req.query.courseId);
  res.json(await Exam.find({ courseId: course._id }));
};

// Live monitor grid (US-09); later changes arrive over Socket.io
exports.monitor = async (req, res) => {
  const exam = await ownedExam(req.user, req.params.id);
  const attempts = await Attempt.find({ examId: exam._id }).populate('studentId', 'name rollNo');
  const { riskThresholds } = await getPolicy();
  res.json({
    exam: { id: exam._id, title: exam.title, maxViolations: exam.maxViolations },
    students: attempts.map((a) => ({
      attemptId: a._id,
      student: a.studentId,
      status: a.status,
      currentQuestion: a.currentQuestion,
      totalQuestions: a.paper.length,
      violationCount: a.violationCount,
      riskScore: a.riskScore,
      riskLevel: a.riskOverride?.level || riskLevel(a.riskScore, riskThresholds),
      endsAt: a.endsAt,
    })),
  });
};

exports.violations = async (req, res) => {
  const exam = await ownedExam(req.user, req.params.id);
  const ids = await Attempt.find({ examId: exam._id }).distinct('_id');
  res.json(await Violation.find({ attemptId: { $in: ids } }).sort({ occurredAt: -1 }).limit(500));
};

exports.publishResults = async (req, res) => {
  const exam = await ownedExam(req.user, req.params.id);
  if (await Attempt.exists({ examId: exam._id, status: 'in_progress' })) {
    throw new ApiError(409, 'Some students are still taking this exam');
  }
  if (await Attempt.exists({ examId: exam._id, gradingComplete: false })) {
    throw new ApiError(409, 'Some short answers are still ungraded');
  }
  exam.resultsPublished = true;
  await exam.save();
  await audit(req.user, 'exam.publishResults', exam._id);
  res.json(exam);
};

exports.exportResults = async (req, res) => {
  const exam = await ownedExam(req.user, req.params.id);
  const attempts = await Attempt.find({ examId: exam._id }).populate('studentId', 'name rollNo');
  await resultsWorkbook(res, exam, attempts, (await getPolicy()).riskThresholds);
};
