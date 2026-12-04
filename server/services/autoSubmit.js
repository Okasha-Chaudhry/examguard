// NFR-03: every 30 seconds, submit the attempts whose time is over
const cron = require('node-cron');
const { query } = require('../config/db');
const { submitAttempt } = require('./grading');

async function submitExpiredAttempts() {
  const expired = await query("SELECT id FROM attempts WHERE status = 'in_progress' AND ends_at <= now()");
  for (const attempt of expired) {
    await submitAttempt(attempt.id, 'time_expired');
  }

  // A blocked student's timer is paused, but once the exam itself has closed it must end
  const closed = await query(
    `SELECT a.id FROM attempts a JOIN exams e ON e.id = a.exam_id
     WHERE a.status = 'blocked' AND e.closes_at <= now()`,
  );
  for (const attempt of closed) {
    await submitAttempt(attempt.id, 'exam_closed');
  }
}

function startAutoSubmit() {
  cron.schedule('*/30 * * * * *', () => {
    submitExpiredAttempts().catch((err) => console.log('Auto submit failed:', err.message));
  });
}

module.exports = startAutoSubmit;
