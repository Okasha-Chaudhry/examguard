const router = require('express').Router();
const { protect, allowRoles } = require('../middleware/auth');
const admin = require('../controllers/adminController');

router.use(protect, allowRoles('admin')); // every route below is only for admin

router.get('/users', admin.getUsers);
router.post('/users', admin.createUser);
router.patch('/users/:id', admin.updateUser);
router.delete('/users/:id', admin.deleteUser);
router.get('/departments', admin.getDepartments);
router.post('/departments', admin.createDepartment);
router.patch('/departments/:id', admin.updateDepartment);
router.delete('/departments/:id', admin.deleteDepartment);
router.get('/courses', admin.getAllCourses);
router.get('/audit-logs', admin.getAuditLogs);
router.get('/security-policy', admin.getSecurityPolicy);
router.patch('/security-policy', admin.updateSecurityPolicy);

module.exports = router;
