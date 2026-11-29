const mongoose = require('mongoose');

// One rule of the paper, e.g. "3 easy mcq questions from topic react"
const ruleSchema = new mongoose.Schema({
  topic: { type: String, lowercase: true },
  difficulty: String,
  type: { type: String },
  count: { type: Number, required: true, min: 1 },
}, { _id: false });

const examSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  bankId: { type: mongoose.Schema.Types.ObjectId, ref: 'QuestionBank', required: true },
  title: { type: String, required: true },
  durationMin: { type: Number, required: true, min: 1 },
  opensAt: { type: Date, required: true },
  closesAt: { type: Date, required: true },
  maxViolations: { type: Number, default: 5, min: 1 },
  distribution: [ruleSchema],
  isPublished: { type: Boolean, default: false },
  resultsPublished: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('Exam', examSchema);
