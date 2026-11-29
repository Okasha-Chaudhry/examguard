const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  bankId: { type: mongoose.Schema.Types.ObjectId, ref: 'QuestionBank', required: true },
  type: { type: String, enum: ['mcq', 'true_false', 'short_answer'], required: true },
  text: { type: String, required: true },
  topic: { type: String, required: true, lowercase: true },
  difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
  options: [String],
  correctAnswer: String, // empty for short answers, the teacher marks them
  marks: { type: Number, default: 1 },
});

module.exports = mongoose.model('Question', questionSchema);
