const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { requireAuth, allow } = require('../middleware/auth');
const auth = require('../controllers/authController');
const admin = require('../controllers/adminController');
const course = require('../controllers/courseController');
const question = require('../controllers/questionController');
const exam = require('../controllers/examController');
const attempt = require('../controllers/attemptController');
const report = require('../controllers/reportController');

const staff = allow('teacher', 'admin');
const student = allow('student');
const adminOnly = allow('admin');
// Counts failed logins only, so a whole lab behind one IP can still sign in
const limits = { windowMs: 15 * 60 * 1000, standardHeaders: true, legacyHeaders: false };
const loginLimit = rateLimit({ ...limits, limit: 30, skipSuccessfulRequests: true });
const signupLimit = rateLimit({ ...limits, limit: 100 });

router.get('/health', (_req, res) => res.json({ status: 'ok', time: new Date() }));
router.post('/auth/register', signupLimit, auth.register);
router.post('/auth/login', loginLimit, auth.login);
router.post('/auth/logout', auth.logout);

router.use(requireAuth);
router.get('/auth/me', auth.me);

// Admin (UC-05)
router.route('/admin/users').get(adminOnly, admin.listUsers).post(adminOnly, admin.createUser);
router.route('/admin/users/:id').patch(adminOnly, admin.updateUser).delete(adminOnly, admin.deactivateUser);
router.route('/admin/departments').get(adminOnly, admin.listDepartments).post(adminOnly, admin.createDepartment);
router.patch('/admin/departments/:id', adminOnly, admin.updateDepartment);
router.route('/admin/security-policy').get(adminOnly, admin.getSecurityPolicy).patch(adminOnly, admin.updateSecurityPolicy);
router.get('/admin/courses', adminOnly, admin.listCourses);
router.get('/admin/audit-logs', adminOnly, admin.auditLogs);

// Courses (US-02)
router.route('/courses').get(course.mine).post(allow('teacher'), course.create);
router.post('/courses/join', student, course.join);
router.get('/courses/:id/roster', staff, course.roster);

// Question banks (US-03)
router.route('/banks').get(staff, question.listBanks).post(staff, question.createBank);
router.route('/banks/:id').patch(staff, question.renameBank).delete(staff, question.removeBank);
router.route('/banks/:id/questions').get(staff, question.listQuestions).post(staff, question.addQuestion);
router.route('/questions/:id').patch(staff, question.updateQuestion).delete(staff, question.removeQuestion);

// Exams (US-04, US-09)
router.route('/exams').get(exam.list).post(staff, exam.create);
router.patch('/exams/:id', staff, exam.update);
router.post('/exams/:id/publish', staff, exam.publish);
router.get('/exams/:id/monitor', staff, exam.monitor);
router.get('/exams/:id/violations', staff, exam.violations);
router.post('/exams/:id/publish-results', staff, exam.publishResults);
router.get('/exams/:id/export.xlsx', staff, exam.exportResults);

// Attempts (US-05 to US-08)
router.post('/exams/:examId/attempts', student, attempt.start);
router.get('/attempts/:id', student, attempt.get);
router.post('/attempts/:id/autosave', student, attempt.autosave);
router.post('/attempts/:id/submit', student, attempt.submit);
router.post('/attempts/:id/violations', student, attempt.violation);
router.post('/violation', student, attempt.violation); // path used in the Deliverable 2 sequence diagram
router.post('/attempts/:id/snapshots', student, attempt.snapshot);

// Reports and results (US-10, UC-07)
router.get('/attempts/:id/report', staff, report.integrity);
router.get('/attempts/:id/report.pdf', staff, report.integrityPdf);
router.patch('/attempts/:id/grade', staff, report.grade);
router.patch('/attempts/:id/risk', staff, report.overrideRisk);
router.get('/snapshots/:id/image', staff, report.snapshotImage);
router.get('/results/me', student, report.myResults);

module.exports = router;
