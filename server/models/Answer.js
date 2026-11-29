const mongoose = require('mongoose');

const answerSchema = new mongoose.Schema({
  attemptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attempt', required: true },
  questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
  response: { type: String, default: '' },
  awardedMarks: Number,
  feedback: String,
}, { timestamps: true });

// Only one answer per question in an attempt
answerSchema.index({ attemptId: 1, questionId: 1 }, { unique: true });

module.exports = mongoose.model('Answer', answerSchema);
