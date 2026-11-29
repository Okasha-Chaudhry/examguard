const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const report = require('../controllers/reportController');

const staff = [protect, allowRoles('teacher', 'admin')];

router.get('/attempts/:id/report', staff, report.getReport);
router.get('/attempts/:id/pdf', staff, report.downloadPdf);
router.patch('/attempts/:id/grade', staff, report.gradeShortAnswers);
router.patch('/attempts/:id/risk', staff, report.overrideRisk);
router.get('/results/me', protect, allowRoles('student'), report.getMyResults);

module.exports = router;
