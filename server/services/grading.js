// Auto-grading and submitting
const Answer = require('../models/Answer');
const Attempt = require('../models/Attempt');
const { sendToTeacher } = require('../socket');

// MCQ and True/False are marked automatically. Short answers wait for the teacher
async function gradeAttempt(attempt) {
  const answers = await Answer.find({ attemptId: attempt._id });
  let objectiveScore = 0;
  let manualScore = 0;
  let maxScore = 0;
  let notGraded = 0;

  for (const question of attempt.paper) {
    maxScore += question.marks;
    const answer = answers.find((a) => String(a.questionId) === String(question.questionId));
    if (!answer) continue; // not answered = 0 marks

    if (question.type === 'short_answer') {
      if (answer.response && answer.awardedMarks === undefined) notGraded++;
      else manualScore += answer.awardedMarks || 0;
    } else {
      answer.awardedMarks = answer.response === question.correctAnswer ? question.marks : 0;
      objectiveScore += answer.awardedMarks;
      await answer.save();
    }
  }

  attempt.objectiveScore = objectiveScore;
  attempt.manualScore = manualScore;
  attempt.totalScore = objectiveScore + manualScore;
  attempt.maxScore = maxScore;
  attempt.gradingComplete = notGraded === 0;
  await attempt.save();
  return attempt;
}

// reason: manual, time_expired or violation_limit
async function submitAttempt(attemptId, reason) {
  // Changes only if it is still running, so it cannot be submitted twice
  const attempt = await Attempt.findOneAndUpdate(
    { _id: attemptId, status: 'in_progress' },
    { status: 'submitted', submitReason: reason },
    { returnDocument: 'after' },
  );
  if (!attempt) return Attempt.findById(attemptId);

  await gradeAttempt(attempt);
  sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt._id, status: 'submitted', reason });
  return attempt;
}

module.exports = { gradeAttempt, submitAttempt };
