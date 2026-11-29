const mongoose = require('mongoose');

const snapshotSchema = new mongoose.Schema({
  attemptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attempt', required: true },
  violationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Violation' },
  imageUrl: { type: String, required: true }, // Cloudinary link
  capturedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Snapshot', snapshotSchema);
