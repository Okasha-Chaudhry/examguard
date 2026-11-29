const { Setting } = require('../models');
const { VIOLATION_WEIGHTS, RISK_THRESHOLDS, DEFAULT_MAX_VIOLATIONS } = require('../shared/constants');
const { ApiError } = require('../shared/utils');

const KEY = 'global';
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Saved values on top of the defaults
async function getPolicy() {
  const saved = await Setting.findOne({ key: KEY }).lean();
  return {
    violationWeights: { ...VIOLATION_WEIGHTS, ...saved?.violationWeights },
    riskThresholds: {
      medium: saved?.riskThresholds?.medium ?? RISK_THRESHOLDS.medium,
      high: saved?.riskThresholds?.high ?? RISK_THRESHOLDS.high,
    },
    defaultMaxViolations: saved?.defaultMaxViolations ?? DEFAULT_MAX_VIOLATIONS,
  };
}

// Partial update: only the supplied values change
async function updatePolicy(changes = {}) {
  const next = await getPolicy();
  const { violationWeights, riskThresholds, defaultMaxViolations } = changes;

  if (violationWeights !== undefined) {
    for (const [type, weight] of Object.entries(violationWeights || {})) {
      if (!Object.hasOwn(VIOLATION_WEIGHTS, type)) throw new ApiError(400, `Unknown violation type: ${type}`);
      if (!isInt(weight, 0, 100)) throw new ApiError(400, 'Each weight must be a whole number from 0 to 100');
      next.violationWeights[type] = weight;
    }
  }
  if (riskThresholds !== undefined) {
    const t = { ...next.riskThresholds, ...riskThresholds };
    if (!isInt(t.medium, 1, 10000) || !isInt(t.high, 1, 10000) || t.medium >= t.high) {
      throw new ApiError(400, 'riskThresholds need whole numbers with medium lower than high');
    }
    next.riskThresholds = { medium: t.medium, high: t.high };
  }
  if (defaultMaxViolations !== undefined) {
    if (!isInt(defaultMaxViolations, 1, 100)) throw new ApiError(400, 'defaultMaxViolations must be 1 to 100');
    next.defaultMaxViolations = defaultMaxViolations;
  }

  await Setting.updateOne({ key: KEY }, { $set: next }, { upsert: true });
  return next;
}

module.exports = { getPolicy, updatePolicy };
