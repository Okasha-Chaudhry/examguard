const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const exam = require('../controllers/examController');
const attempt = require('../controllers/attemptController');
const report = require('../controllers/reportController');

const staff = allowRoles('teacher', 'admin');

router.use(protect);

router.get('/', exam.getExams);
router.post('/', staff, exam.createExam);
router.patch('/:id', staff, exam.updateExam);
router.delete('/:id', staff, exam.deleteExam);
router.post('/:id/publish', staff, exam.publishExam);
router.get('/:id/monitor', staff, exam.getMonitor);
router.post('/:id/publish-results', staff, exam.publishResults);
router.get('/:id/excel', staff, report.downloadExcel);
router.post('/:id/start', allowRoles('student'), attempt.startExam);

module.exports = router;
