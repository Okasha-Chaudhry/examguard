// NFR-03: every 30 seconds, submit the attempts whose time is over
const cron = require('node-cron');
const { query } = require('../config/db');
const { submitAttempt } = require('./grading');

async function submitExpiredAttempts() {
  const expired = await query("SELECT id FROM attempts WHERE status = 'in_progress' AND ends_at <= now()");
  for (const attempt of expired) {
    await submitAttempt(attempt.id, 'time_expired');
  }
}

function startAutoSubmit() {
  cron.schedule('*/30 * * * * *', () => {
    submitExpiredAttempts().catch((err) => console.log('Auto submit failed:', err.message));
  });
}

module.exports = startAutoSubmit;
