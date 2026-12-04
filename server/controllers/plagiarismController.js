// Plagiarism check between students of the same assignment or exam
const { query, queryOne } = require('../config/db');
const { findSimilarPairs, readThreshold, toWords, MIN_WORDS } = require('../services/plagiarism');
const { httpError, getMyCourse, getMyExam, addAuditLog } = require('../utils/helpers');

function getThreshold(req) {
  const threshold = readThreshold(req.query.threshold);
  if (threshold === null) throw httpError(400, 'threshold must be a percent between 1 and 100');
  return threshold;
}

// GET /api/assignments/:id/plagiarism?threshold=50
async function checkAssignment(req, res) {
  const threshold = getThreshold(req);
  const assignment = await queryOne('SELECT * FROM assignments WHERE id = $1', [req.params.id]);
  if (!assignment) throw httpError(404, 'Assignment not found');
  await getMyCourse(req.user, assignment.courseId);

  const submissions = await query(
    `SELECT s.id, s.student_id, s.text, u.name, u.roll_no
     FROM submissions s JOIN users u ON u.id = s.student_id
     WHERE s.assignment_id = $1`,
    [assignment.id],
  );
  const answers = submissions.map((s) => ({ studentId: s.studentId, name: s.name, rollNo: s.rollNo, ref: s.id, text: s.text }));
  const pairs = findSimilarPairs(answers, assignment.description, threshold);

  await addAuditLog(req.user, `ran plagiarism check on assignment ${assignment.title}: ${pairs.length} pair(s) flagged`);
  res.json({
    assignment: assignment.title,
    threshold: Math.round(threshold * 100),
    submissions: submissions.length,
    tooShortToCheck: answers.filter((a) => toWords(a.text).length < MIN_WORDS).length,
    pairs,
  });
}

// GET /api/exams/:id/plagiarism?threshold=50
// Every student gets a random paper, so short answers are compared question by question.
async function checkExam(req, res) {
  const threshold = getThreshold(req);
  const exam = await getMyExam(req.user, req.params.id);

  const rows = await query(
    `SELECT a.id AS attempt_id, a.student_id, a.paper, u.name, u.roll_no, ans.question_id, ans.response
     FROM attempts a
     JOIN users u ON u.id = a.student_id
     JOIN answers ans ON ans.attempt_id = a.id
     WHERE a.exam_id = $1 AND ans.response <> ''`,
    [exam.id],
  );

  // Group the short answers by question
  const byQuestion = new Map();
  for (const row of rows) {
    const question = row.paper.find((q) => q.questionId === row.questionId);
    if (!question || question.type !== 'short_answer') continue; // MCQ answers are meant to be the same

    if (!byQuestion.has(row.questionId)) byQuestion.set(row.questionId, { text: question.text, answers: [] });
    byQuestion.get(row.questionId).answers.push({
      studentId: row.studentId, name: row.name, rollNo: row.rollNo, ref: row.attemptId, text: row.response,
    });
  }

  const questions = [];
  for (const [questionId, { text, answers }] of byQuestion) {
    const pairs = findSimilarPairs(answers, text, threshold);
    if (pairs.length > 0) questions.push({ questionId, question: text, answersChecked: answers.length, pairs });
  }

  // Students who appear in at least one flagged pair
  const flagged = new Set();
  for (const q of questions) {
    for (const pair of q.pairs) {
      flagged.add(pair.studentA.id);
      flagged.add(pair.studentB.id);
    }
  }

  await addAuditLog(req.user, `ran plagiarism check on exam ${exam.title}: ${flagged.size} student(s) flagged`);
  res.json({
    exam: exam.title,
    threshold: Math.round(threshold * 100),
    shortAnswerQuestions: byQuestion.size,
    studentsFlagged: flagged.size,
    questions,
  });
}

module.exports = { checkAssignment, checkExam };
