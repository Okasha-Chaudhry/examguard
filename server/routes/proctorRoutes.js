const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const proctor = require('../controllers/proctorController');

const staff = [protect, allowRoles('teacher', 'admin')];

// Block / resume / submit one student's exam
router.post('/attempts/:id/block', staff, proctor.blockAttempt);
router.post('/attempts/:id/resume', staff, proctor.resumeAttempt);
router.post('/attempts/:id/force-submit', staff, proctor.forceSubmit);

// Attendance for one exam
router.get('/exams/:id/attendance', staff, proctor.getAttendance);
router.put('/exams/:id/attendance', staff, proctor.setAttendance);

module.exports = router;
