const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const plagiarism = require('../controllers/plagiarismController');

const staff = [protect, allowRoles('teacher', 'admin')];

// Add ?threshold=60 to flag only pairs that are at least 60% alike (default 50)
router.get('/assignments/:id/plagiarism', staff, plagiarism.checkAssignment);
router.get('/exams/:id/plagiarism', staff, plagiarism.checkExam);

module.exports = router;
