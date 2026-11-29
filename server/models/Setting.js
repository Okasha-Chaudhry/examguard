const mongoose = require('mongoose');
const { VIOLATION_WEIGHTS } = require('../utils/constants');

// Global security policy. There is only one document in this collection.
const settingSchema = new mongoose.Schema({
  key: { type: String, default: 'global', unique: true },
  violationWeights: { type: Object, default: VIOLATION_WEIGHTS },
  mediumRiskScore: { type: Number, default: 10, min: 1 },
  highRiskScore: { type: Number, default: 25, min: 1 },
  defaultMaxViolations: { type: Number, default: 5, min: 1 },
});

module.exports = mongoose.model('Setting', settingSchema);
