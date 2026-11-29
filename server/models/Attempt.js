const mongoose = require('mongoose');

// A question as it appears in one student's paper (a copy, so later edits do not change it)
const paperQuestionSchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question' },
  type: { type: String },
  text: String,
  options: [String],
  correctAnswer: String, // never sent to the student
  marks: Number,
}, { _id: false });

// One student's attempt of one exam
const attemptSchema = new mongoose.Schema({
  examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  paper: [paperQuestionSchema],
  startedAt: { type: Date, required: true },
  endsAt: { type: Date, required: true }, // decided by the server
  status: { type: String, enum: ['in_progress', 'submitted'], default: 'in_progress' },
  submitReason: String, // manual, time_expired or violation_limit
  currentQuestion: { type: Number, default: 0 },
  violationCount: { type: Number, default: 0 },
  riskScore: { type: Number, default: 0 },
  riskOverride: String, // set by the teacher: low, medium or high
  objectiveScore: { type: Number, default: 0 },
  manualScore: { type: Number, default: 0 },
  totalScore: { type: Number, default: 0 },
  maxScore: { type: Number, default: 0 },
  gradingComplete: { type: Boolean, default: false },
}, { timestamps: true });

// NFR-04: one student can have only one attempt per exam
attemptSchema.index({ examId: 1, studentId: 1 }, { unique: true });

module.exports = mongoose.model('Attempt', attemptSchema);
