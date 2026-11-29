const mongoose = require('mongoose');

const violationSchema = new mongoose.Schema({
  attemptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attempt', required: true },
  type: { type: String, required: true }, // tab_switch, copy_paste ...
  weight: { type: Number, required: true },
  occurredAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Violation', violationSchema);
