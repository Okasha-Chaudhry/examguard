// Auto-grading and submitting
const { query, queryOne } = require('../config/db');
const { sendToTeacher, sendToStudent } = require('../socket');

// MCQ and True/False are marked automatically. Short answers wait for the teacher
async function gradeAttempt(attempt) {
  const answers = await query('SELECT * FROM answers WHERE attempt_id = $1', [attempt.id]);
  let objectiveScore = 0;
  let manualScore = 0;
  let maxScore = 0;
  let notGraded = 0;

  for (const question of attempt.paper) {
    maxScore += question.marks;
    const answer = answers.find((a) => a.questionId === question.questionId);
    if (!answer) continue; // not answered = 0 marks

    if (question.type === 'short_answer') {
      if (answer.response && answer.awardedMarks === null) notGraded++;
      else manualScore += answer.awardedMarks || 0;
    } else {
      const marks = answer.response === question.correctAnswer ? question.marks : 0;
      objectiveScore += marks;
      await query('UPDATE answers SET awarded_marks = $1 WHERE id = $2', [marks, answer.id]);
    }
  }

  return queryOne(
    `UPDATE attempts SET objective_score = $1, manual_score = $2, total_score = $3, max_score = $4, grading_complete = $5
     WHERE id = $6 RETURNING *`,
    [objectiveScore, manualScore, objectiveScore + manualScore, maxScore, notGraded === 0, attempt.id],
  );
}

// reason: manual, time_expired, violation_limit, teacher or exam_closed
async function submitAttempt(attemptId, reason) {
  // Changes only if it is not submitted yet, so it cannot be submitted twice
  const attempt = await queryOne(
    `UPDATE attempts SET status = 'submitted', submit_reason = $1
     WHERE id = $2 AND status IN ('in_progress', 'blocked') RETURNING *`,
    [reason, attemptId],
  );
  if (!attempt) return queryOne('SELECT * FROM attempts WHERE id = $1', [attemptId]);

  const graded = await gradeAttempt(attempt);
  sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'submitted', reason });
  sendToStudent(attempt.id, 'attempt:submitted', { reason });
  return graded;
}

module.exports = { gradeAttempt, submitAttempt };
