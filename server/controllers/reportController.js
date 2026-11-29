// US-10: integrity report, manual grading, PDF / Excel export and student results
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const Exam = require('../models/Exam');
const Attempt = require('../models/Attempt');
const Answer = require('../models/Answer');
const Violation = require('../models/Violation');
const Snapshot = require('../models/Snapshot');
const User = require('../models/User');
const { gradeAttempt } = require('../services/grading');
const { httpError, getMyExam, getPolicy, getRiskLevel, addAuditLog } = require('../utils/helpers');

// Attempt of an exam that belongs to this teacher
async function getTeacherAttempt(user, attemptId) {
  const attempt = await Attempt.findById(attemptId);
  if (!attempt) throw httpError(404, 'Attempt not found');
  const exam = await getMyExam(user, attempt.examId);
  return { attempt, exam };
}

// Collect everything needed for one report
async function buildReport(user, attemptId) {
  const { attempt, exam } = await getTeacherAttempt(user, attemptId);
  const policy = await getPolicy();
  return {
    exam,
    attempt,
    student: await User.findById(attempt.studentId).select('name email rollNo'),
    answers: await Answer.find({ attemptId: attempt._id }),
    violations: await Violation.find({ attemptId: attempt._id }).sort({ occurredAt: 1 }),
    snapshots: await Snapshot.find({ attemptId: attempt._id }).sort({ capturedAt: 1 }),
    riskLevel: attempt.riskOverride || getRiskLevel(attempt.riskScore, policy),
  };
}

async function getReport(req, res) {
  res.json(await buildReport(req.user, req.params.id));
}

async function downloadPdf(req, res) {
  const { exam, attempt, student, violations, snapshots, riskLevel } = await buildReport(req.user, req.params.id);

  res.attachment('integrity-report.pdf'); // tells the browser to download a PDF file
  const pdf = new PDFDocument();
  pdf.pipe(res);

  pdf.fontSize(18).text('ExamGuard Integrity Report');
  pdf.moveDown();
  pdf.fontSize(12);
  pdf.text(`Exam: ${exam.title}`);
  pdf.text(`Student: ${student.name} (${student.rollNo})`);
  pdf.text(`Score: ${attempt.totalScore} / ${attempt.maxScore}`);
  pdf.text(`Risk score: ${attempt.riskScore} (${riskLevel})`);
  pdf.text(`Snapshots: ${snapshots.length}`);
  pdf.moveDown();
  pdf.text('Violations:');
  for (const violation of violations) {
    pdf.text(`- ${violation.occurredAt.toLocaleString()}  ${violation.type}`);
  }
  pdf.end();
}

async function downloadExcel(req, res) {
  const exam = await getMyExam(req.user, req.params.id);
  const attempts = await Attempt.find({ examId: exam._id }).populate('studentId', 'name rollNo');

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Results');
  sheet.addRow(['Roll No', 'Name', 'Status', 'Score', 'Out of', 'Violations', 'Risk Score']);
  for (const a of attempts) {
    sheet.addRow([a.studentId.rollNo, a.studentId.name, a.status, a.totalScore, a.maxScore, a.violationCount, a.riskScore]);
  }

  res.attachment('results.xlsx');
  await workbook.xlsx.write(res);
  res.end();
}

// Teacher gives marks to short answers: { grades: [{ questionId, marks, feedback }] }
async function gradeShortAnswers(req, res) {
  const { attempt } = await getTeacherAttempt(req.user, req.params.id);
  if (attempt.status !== 'submitted') throw httpError(409, 'Exam is still running');

  const { grades = [] } = req.body;
  for (const grade of grades) {
    const question = attempt.paper.find((q) => String(q.questionId) === String(grade.questionId));
    if (!question || question.type !== 'short_answer') throw httpError(400, 'Only short answers can be graded');
    if (typeof grade.marks !== 'number' || grade.marks < 0 || grade.marks > question.marks) {
      throw httpError(400, `Marks must be between 0 and ${question.marks}`);
    }
    await Answer.updateOne(
      { attemptId: attempt._id, questionId: grade.questionId },
      { awardedMarks: grade.marks, feedback: grade.feedback },
      { upsert: true },
    );
  }

  await gradeAttempt(attempt); // calculate the total again
  await addAuditLog(req.user, `graded attempt ${attempt._id}`);
  res.json({ totalScore: attempt.totalScore, gradingComplete: attempt.gradingComplete });
}

// Teacher can change the risk level after reviewing (UC-02)
async function overrideRisk(req, res) {
  const { attempt } = await getTeacherAttempt(req.user, req.params.id);
  const { level } = req.body;
  if (!['low', 'medium', 'high'].includes(level)) throw httpError(400, 'level must be low, medium or high');

  attempt.riskOverride = level;
  await attempt.save();
  await addAuditLog(req.user, `changed risk of attempt ${attempt._id} to ${level}`);
  res.json({ riskLevel: level });
}

// Student sees results only after the teacher publishes them (UC-07)
async function getMyResults(req, res) {
  const attempts = await Attempt.find({ studentId: req.user._id, status: 'submitted' });
  const results = [];

  for (const attempt of attempts) {
    const exam = await Exam.findById(attempt.examId);
    if (!exam.resultsPublished) continue;

    const answers = await Answer.find({ attemptId: attempt._id });
    results.push({
      exam: exam.title,
      totalScore: attempt.totalScore,
      maxScore: attempt.maxScore,
      answers: answers.map((a) => ({
        questionId: a.questionId, response: a.response, marks: a.awardedMarks, feedback: a.feedback,
      })),
    });
  }
  res.json(results);
}

module.exports = { getReport, downloadPdf, downloadExcel, gradeShortAnswers, overrideRisk, getMyResults };
