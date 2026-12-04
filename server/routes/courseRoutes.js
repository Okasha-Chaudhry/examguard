const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const course = require('../controllers/courseController');

router.use(protect);

router.get('/', course.getMyCourses);
router.post('/', allowRoles('teacher'), course.createCourse);
router.patch('/:id', allowRoles('teacher', 'admin'), course.updateCourse);
router.delete('/:id', allowRoles('teacher', 'admin'), course.deleteCourse);
router.post('/join', allowRoles('student'), course.joinCourse);
router.get('/:id/roster', allowRoles('teacher', 'admin'), course.getRoster);
router.delete('/:id/students/:studentId', allowRoles('teacher', 'admin'), course.removeStudent);

module.exports = router;
