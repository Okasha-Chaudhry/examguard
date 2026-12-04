// US-10: integrity report, manual grading, PDF / Excel export and student results
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const { query, queryOne } = require('../config/db');
const { gradeAttempt } = require('../services/grading');
const { httpError, getMyExam, getPolicy, getRiskLevel, addAuditLog } = require('../utils/helpers');

// Attempt of an exam that belongs to this teacher
async function getTeacherAttempt(user, attemptId) {
  const attempt = await queryOne('SELECT * FROM attempts WHERE id = $1', [attemptId]);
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
    student: await queryOne('SELECT id, name, email, roll_no FROM users WHERE id = $1', [attempt.studentId]),
    answers: await query('SELECT * FROM answers WHERE attempt_id = $1 ORDER BY id', [attempt.id]),
    violations: await query('SELECT * FROM violations WHERE attempt_id = $1 ORDER BY occurred_at', [attempt.id]),
    snapshots: await query('SELECT * FROM snapshots WHERE attempt_id = $1 ORDER BY captured_at', [attempt.id]),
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
  const attempts = await query(
    `SELECT a.*, u.name, u.roll_no FROM attempts a JOIN users u ON u.id = a.student_id
     WHERE a.exam_id = $1 ORDER BY u.roll_no`,
    [exam.id],
  );

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Results');
  sheet.addRow(['Roll No', 'Name', 'Status', 'Score', 'Out of', 'Violations', 'Risk Score']);
  for (const a of attempts) {
    sheet.addRow([a.rollNo, a.name, a.status, a.totalScore, a.maxScore, a.violationCount, a.riskScore]);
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
    await query(
      `INSERT INTO answers (attempt_id, question_id, awarded_marks, feedback) VALUES ($1, $2, $3, $4)
       ON CONFLICT (attempt_id, question_id) DO UPDATE SET awarded_marks = EXCLUDED.awarded_marks, feedback = EXCLUDED.feedback`,
      [attempt.id, question.questionId, grade.marks, grade.feedback],
    );
  }

  const graded = await gradeAttempt(attempt); // calculate the total again
  await addAuditLog(req.user, `graded attempt ${attempt.id}`);
  res.json({ totalScore: graded.totalScore, gradingComplete: graded.gradingComplete });
}

// Teacher can change the risk level after reviewing (UC-02)
async function overrideRisk(req, res) {
  const { attempt } = await getTeacherAttempt(req.user, req.params.id);
  const { level } = req.body;
  if (!['low', 'medium', 'high'].includes(level)) throw httpError(400, 'level must be low, medium or high');

  await query('UPDATE attempts SET risk_override = $1 WHERE id = $2', [level, attempt.id]);
  await addAuditLog(req.user, `changed risk of attempt ${attempt.id} to ${level}`);
  res.json({ riskLevel: level });
}

// Student sees results only after the teacher publishes them (UC-07)
async function getMyResults(req, res) {
  const attempts = await query(
    `SELECT a.*, e.title AS exam_title FROM attempts a JOIN exams e ON e.id = a.exam_id
     WHERE a.student_id = $1 AND a.status = 'submitted' AND e.results_published = TRUE
     ORDER BY a.started_at`,
    [req.user.id],
  );

  const results = [];
  for (const attempt of attempts) {
    const answers = await query('SELECT * FROM answers WHERE attempt_id = $1', [attempt.id]);
    results.push({
      exam: attempt.examTitle,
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
