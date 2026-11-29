const { Attempt, Violation, Exam } = require('../models');
const { VIOLATION_WEIGHTS, riskLevel } = require('../shared/constants');
const { ApiError } = require('../shared/utils');
const { submitAttempt } = require('./gradingEngine');
const realtime = require('./realtime');
const { getPolicy } = require('./policy');

async function recordViolation(attempt, type) {
  if (typeof type !== 'string' || !Object.hasOwn(VIOLATION_WEIGHTS, type)) {
    throw new ApiError(400, `type must be one of: ${Object.keys(VIOLATION_WEIGHTS).join(', ')}`);
  }
  const policy = await getPolicy();
  const weight = policy.violationWeights[type];
  const updated = await Attempt.findOneAndUpdate(
    { _id: attempt._id, status: 'in_progress' },
    { $inc: { violationCount: 1, riskScore: weight } },
    { returnDocument: 'after' },
  );
  if (!updated) throw new ApiError(409, 'Attempt has already been submitted');

  const violation = await Violation.create({ attemptId: attempt._id, type, weight });
  const exam = await Exam.findById(updated.examId);
  const summary = {
    violationId: String(violation._id),
    attemptId: String(updated._id),
    studentId: String(updated.studentId),
    type,
    weight,
    occurredAt: violation.occurredAt,
    violationCount: updated.violationCount,
    maxViolations: exam.maxViolations,
    riskScore: updated.riskScore,
    riskLevel: riskLevel(updated.riskScore, policy.riskThresholds),
  };
  realtime.toExam(updated.examId, 'violation', summary);

  const autoSubmitted = updated.violationCount >= exam.maxViolations;
  if (autoSubmitted) await submitAttempt(updated._id, 'violation_limit');
  return { ...summary, autoSubmitted };
}

module.exports = { recordViolation };
