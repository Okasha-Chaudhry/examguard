// Saves a violation, updates the risk score and auto-submits at the limit (US-07)
const { queryOne } = require('../config/db');
const { submitAttempt } = require('./grading');
const { sendToTeacher } = require('../socket');
const { VIOLATION_WEIGHTS } = require('../utils/constants');
const { httpError, getPolicy, getRiskLevel } = require('../utils/helpers');

async function recordViolation(attempt, type, detail = null) {
  if (!Object.keys(VIOLATION_WEIGHTS).includes(type)) throw httpError(400, 'Unknown violation type');

  const policy = await getPolicy();
  const weight = policy.violationWeights[type];
  const violation = await queryOne(
    'INSERT INTO violations (attempt_id, type, weight, detail) VALUES ($1, $2, $3, $4) RETURNING *',
    [attempt.id, type, weight, detail],
  );

  // "count = count + 1" adds to the old value inside the database, so two requests at once both count
  const updated = await queryOne(
    `UPDATE attempts SET violation_count = violation_count + 1, risk_score = risk_score + $1
     WHERE id = $2 RETURNING *`,
    [weight, attempt.id],
  );

  const result = {
    violationId: violation.id,
    attemptId: attempt.id,
    type,
    detail,
    violationCount: updated.violationCount,
    riskScore: updated.riskScore,
    riskLevel: getRiskLevel(updated.riskScore, policy),
  };
  sendToTeacher(attempt.examId, 'violation', result); // live update for the teacher

  const exam = await queryOne('SELECT max_violations FROM exams WHERE id = $1', [attempt.examId]);
  result.autoSubmitted = updated.violationCount >= exam.maxViolations;
  if (result.autoSubmitted) await submitAttempt(attempt.id, 'violation_limit');

  return result;
}

module.exports = recordViolation;
