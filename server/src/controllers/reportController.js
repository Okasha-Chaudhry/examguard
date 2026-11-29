const path = require('path');
const { Exam, Attempt, Answer, Violation, Snapshot, User } = require('../models');
const { ApiError, findOr404 } = require('../shared/utils');
const { riskLevel } = require('../shared/constants');
const { teacherAttempt } = require('../services/access');
const { gradeAttempt } = require('../services/gradingEngine');
const { integrityPdf } = require('../services/reportExport');
const { UPLOAD_DIR } = require('../services/storage');
const audit = require('../services/audit');
const { getPolicy } = require('../services/policy');

async function reportData(user, attemptId) {
  const { attempt, exam } = await teacherAttempt(user, attemptId);
  const [student, answers, violations, snapshots] = await Promise.all([
    User.findById(attempt.studentId),
    Answer.find({ attemptId: attempt._id }),
    Violation.find({ attemptId: attempt._id }).sort('occurredAt'),
    Snapshot.find({ attemptId: attempt._id }).sort('capturedAt'),
  ]);
  const { riskThresholds } = await getPolicy();
  const level = attempt.riskOverride?.level || riskLevel(attempt.riskScore, riskThresholds);
  return { exam, attempt, student, answers, violations, snapshots, riskLevel: level };
}

// Integrity report (US-10)
exports.integrity = async (req, res) => {
  const data = await reportData(req.user, req.params.id);
  res.json(data);
};

exports.integrityPdf = async (req, res) => integrityPdf(res, await reportData(req.user, req.params.id));

// Manual marks for short answers: { grades: [{ questionId, marks, feedback }] }
exports.grade = async (req, res) => {
  const { attempt } = await teacherAttempt(req.user, req.params.id);
  if (attempt.status !== 'submitted') throw new ApiError(409, 'Attempt is still in progress');
  const grades = req.body?.grades;
  if (!Array.isArray(grades) || !grades.length) throw new ApiError(400, 'grades must be a non-empty list');

  const questions = new Map(attempt.paper.map((q) => [String(q.questionId), q]));
  const ops = grades.map((g) => {
    const q = questions.get(String(g?.questionId));
    if (!q || q.type !== 'short_answer') throw new ApiError(400, 'Only short-answer questions in this paper can be graded');
    if (typeof g.marks !== 'number' || g.marks < 0 || g.marks > q.marks) {
      throw new ApiError(400, `marks must be between 0 and ${q.marks}`);
    }
    return {
      updateOne: {
        filter: { attemptId: attempt._id, questionId: q.questionId },
        update: { $set: { awardedMarks: g.marks, feedback: String(g.feedback || '') } },
        upsert: true,
      },
    };
  });
  await Answer.bulkWrite(ops);
  await gradeAttempt(attempt);
  await audit(req.user, 'attempt.grade', attempt._id);
  res.json({ totalScore: attempt.totalScore, maxScore: attempt.maxScore, gradingComplete: attempt.gradingComplete });
};

// Manual risk override (UC-02 postcondition)
exports.overrideRisk = async (req, res) => {
  const { attempt } = await teacherAttempt(req.user, req.params.id);
  const { level, note } = req.body || {};
  if (!['low', 'medium', 'high'].includes(level)) throw new ApiError(400, 'level must be low, medium or high');
  attempt.riskOverride = { level, note: String(note || ''), by: req.user._id };
  await attempt.save();
  await audit(req.user, 'attempt.riskOverride', attempt._id);
  res.json(attempt.riskOverride);
};

// Student results, only after the teacher publishes them (UC-07)
exports.myResults = async (req, res) => {
  const attempts = await Attempt.find({ studentId: req.user._id, status: 'submitted' });
  const exams = await Exam.find({ _id: { $in: attempts.map((a) => a.examId) }, resultsPublished: true });
  const examById = new Map(exams.map((e) => [String(e._id), e]));
  const results = [];
  for (const a of attempts) {
    const exam = examById.get(String(a.examId));
    if (!exam) continue;
    const answers = await Answer.find({ attemptId: a._id }).lean();
    const byQ = new Map(answers.map((x) => [String(x.questionId), x]));
    results.push({
      attemptId: a._id,
      examTitle: exam.title,
      totalScore: a.totalScore,
      maxScore: a.maxScore,
      violationCount: a.violationCount,
      questions: a.paper.map((q) => {
        const ans = byQ.get(String(q.questionId));
        return { text: q.text, response: ans?.response || '', awarded: ans?.awardedMarks || 0, marks: q.marks, feedback: ans?.feedback };
      }),
    });
  }
  res.json(results);
};

// Locally stored snapshots are private: only the exam's teacher or an admin can view them
exports.snapshotImage = async (req, res) => {
  const snapshot = await findOr404(Snapshot, req.params.id);
  await teacherAttempt(req.user, snapshot.attemptId);
  const { localFile } = await Snapshot.findById(snapshot._id).select('+localFile');
  if (!localFile) throw new ApiError(404, 'Image is not stored locally');
  res.sendFile(path.join(UPLOAD_DIR, localFile));
};
