const mongoose = require('mongoose');

const questionBankSchema = new mongoose.Schema({
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  name: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

// The third value is the collection name in MongoDB
module.exports = mongoose.model('QuestionBank', questionBankSchema, 'question_banks');
