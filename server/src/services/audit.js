const { AuditLog } = require('../models');

module.exports = (actor, action, target) =>
  AuditLog.create({ actorId: actor?._id, action, target: String(target || '') });
