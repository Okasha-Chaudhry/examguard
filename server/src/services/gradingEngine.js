const { Answer, Attempt } = require('../models');
const realtime = require('./realtime');

// Recalculate scores. Objective items are automatic; short answers wait for the teacher.
async function gradeAttempt(attempt) {
  const answers = await Answer.find({ attemptId: attempt._id });
  const byQuestion = new Map(answers.map((a) => [String(a.questionId), a]));
  let objective = 0;
  let manual = 0;
  let max = 0;
  let pending = 0;

  for (const q of attempt.paper) {
    max += q.marks;
    const ans = byQuestion.get(String(q.questionId));
    if (q.type === 'short_answer') {
      if (ans?.response && ans.awardedMarks == null) pending++;
      manual += ans?.awardedMarks || 0;
    } else {
      const marks = ans && ans.response === q.correctAnswer ? q.marks : 0;
      objective += marks;
      if (ans) {
        ans.awardedMarks = marks;
        await ans.save();
      }
    }
  }

  Object.assign(attempt, {
    objectiveScore: objective,
    manualScore: manual,
    totalScore: objective + manual,
    maxScore: max,
    gradingComplete: pending === 0,
  });
  await attempt.save();
  return attempt;
}

// Atomic status flip, so a manual submit, the cron sweep and the violation limit cannot double-submit
async function submitAttempt(attemptId, reason) {
  const attempt = await Attempt.findOneAndUpdate(
    { _id: attemptId, status: 'in_progress' },
    { $set: { status: 'submitted', submitReason: reason, submittedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!attempt) return Attempt.findById(attemptId);

  await gradeAttempt(attempt);
  const payload = { attemptId: String(attempt._id), studentId: String(attempt.studentId), status: 'submitted', reason };
  realtime.toExam(attempt.examId, 'attempt:status', payload);
  realtime.toAttempt(attempt._id, 'attempt:submitted', payload);
  return attempt;
}

module.exports = { gradeAttempt, submitAttempt };
