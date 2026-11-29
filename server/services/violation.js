// Saves a violation, updates the risk score and auto-submits at the limit (US-07)
const Violation = require('../models/Violation');
const Attempt = require('../models/Attempt');
const Exam = require('../models/Exam');
const { submitAttempt } = require('./grading');
const { sendToTeacher } = require('../socket');
const { VIOLATION_WEIGHTS } = require('../utils/constants');
const { httpError, getPolicy, getRiskLevel } = require('../utils/helpers');

async function recordViolation(attempt, type) {
  if (!Object.keys(VIOLATION_WEIGHTS).includes(type)) throw httpError(400, 'Unknown violation type');

  const policy = await getPolicy();
  const weight = policy.violationWeights[type];
  const violation = await Violation.create({ attemptId: attempt._id, type, weight });

  // $inc adds to the old value inside the database
  const updated = await Attempt.findByIdAndUpdate(
    attempt._id,
    { $inc: { violationCount: 1, riskScore: weight } },
    { returnDocument: 'after' },
  );

  const result = {
    violationId: violation._id,
    attemptId: attempt._id,
    type,
    violationCount: updated.violationCount,
    riskScore: updated.riskScore,
    riskLevel: getRiskLevel(updated.riskScore, policy),
  };
  sendToTeacher(attempt.examId, 'violation', result); // live update for the teacher

  const exam = await Exam.findById(attempt.examId);
  result.autoSubmitted = updated.violationCount >= exam.maxViolations;
  if (result.autoSubmitted) await submitAttempt(attempt._id, 'violation_limit');

  return result;
}

module.exports = recordViolation;
