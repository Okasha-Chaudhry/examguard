const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const assignment = require('../controllers/assignmentController');

const staff = allowRoles('teacher', 'admin');
const student = allowRoles('student');

router.use(protect);

// Teacher and student
router.get('/assignments', assignment.getAssignments);

// Teacher
router.post('/assignments', staff, assignment.createAssignment);
router.patch('/assignments/:id', staff, assignment.updateAssignment);
router.delete('/assignments/:id', staff, assignment.deleteAssignment);
router.post('/assignments/:id/publish', staff, assignment.publishAssignment);
router.get('/assignments/:id/submissions', staff, assignment.getSubmissions);
router.post('/assignments/:id/publish-results', staff, assignment.publishResults);
router.post('/submissions/:id/ai-grade', staff, assignment.aiGradeSubmission);
router.patch('/submissions/:id/approve', staff, assignment.approveSubmission);

// Student
router.post('/assignments/:id/submit', student, assignment.submitAssignment);
router.get('/assignments/:id/my-submission', student, assignment.getMySubmission);

module.exports = router;
