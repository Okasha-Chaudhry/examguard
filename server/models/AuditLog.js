const mongoose = require('mongoose');

// Record of important actions, shown to the admin
const auditLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  action: { type: String, required: true },
  at: { type: Date, default: Date.now },
});

module.exports = mongoose.model('AuditLog', auditLogSchema, 'audit_logs');
