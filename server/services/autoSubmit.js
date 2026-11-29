// NFR-03: every 30 seconds, submit the attempts whose time is over
const cron = require('node-cron');
const Attempt = require('../models/Attempt');
const { submitAttempt } = require('./grading');

async function submitExpiredAttempts() {
  // $lte means "less than or equal to now"
  const expired = await Attempt.find({ status: 'in_progress', endsAt: { $lte: new Date() } });
  for (const attempt of expired) {
    await submitAttempt(attempt._id, 'time_expired');
  }
}

function startAutoSubmit() {
  cron.schedule('*/30 * * * * *', () => {
    submitExpiredAttempts().catch((err) => console.log('Auto submit failed:', err.message));
  });
}

module.exports = startAutoSubmit;
