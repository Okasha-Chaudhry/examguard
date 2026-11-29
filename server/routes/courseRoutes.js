const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const course = require('../controllers/courseController');

router.use(protect);

router.get('/', course.getMyCourses);
router.post('/', allowRoles('teacher'), course.createCourse);
router.post('/join', allowRoles('student'), course.joinCourse);
router.get('/:id/roster', allowRoles('teacher', 'admin'), course.getRoster);

module.exports = router;
