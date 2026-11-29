const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const attempt = require('../controllers/attemptController');

const student = [protect, allowRoles('student')];

router.get('/attempts/:id', student, attempt.getAttempt);
router.post('/attempts/:id/autosave', student, attempt.autoSave);
router.post('/attempts/:id/submit', student, attempt.submitExam);
router.post('/attempts/:id/snapshots', student, attempt.uploadSnapshot);
router.post('/violation', student, attempt.reportViolation); // same path as the sequence diagram

module.exports = router;
