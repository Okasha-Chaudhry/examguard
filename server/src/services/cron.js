const cron = require('node-cron');
const { Attempt } = require('../models');
const { submitAttempt } = require('./gradingEngine');

async function sweepExpiredAttempts() {
  const expired = await Attempt.find({ status: 'in_progress', endsAt: { $lte: new Date() } }).select('_id');
  for (const { _id } of expired) {
    try {
      await submitAttempt(_id, 'time_expired');
    } catch (err) {
      console.error(`Auto-submit failed for attempt ${_id}:`, err.message);
    }
  }
  return expired.length;
}

// Every 30 seconds (NFR-03)
const startSweeper = () =>
  cron.schedule('*/30 * * * * *', () => sweepExpiredAttempts().catch((e) => console.error(e)), { noOverlap: true });

module.exports = { sweepExpiredAttempts, startSweeper };
