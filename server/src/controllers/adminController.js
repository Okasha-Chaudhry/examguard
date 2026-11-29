const { User, Department, Course, AuditLog } = require('../models');
const { ApiError, pick, requireStrings, findOr404 } = require('../shared/utils');
const audit = require('../services/audit');
const { getPolicy, updatePolicy } = require('../services/policy');

const USER_FIELDS = ['name', 'email', 'role', 'rollNo', 'departmentId', 'isActive'];

exports.listUsers = async (req, res) => {
  const filter = typeof req.query.role === 'string' ? { role: req.query.role } : {};
  res.json(await User.find(filter).sort({ createdAt: -1 }));
};

exports.createUser = async (req, res) => {
  requireStrings(req.body, ['name', 'email', 'password', 'role']);
  if (req.body.password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters');
  const user = await User.create({
    ...pick(req.body, USER_FIELDS),
    passwordHash: await User.hashPassword(req.body.password),
  });
  await audit(req.user, 'user.create', user._id);
  res.status(201).json(user);
};

exports.updateUser = async (req, res) => {
  const user = await findOr404(User, req.params.id);
  const changes = pick(req.body, USER_FIELDS);
  const self = String(user._id) === String(req.user._id);
  if (self && (changes.isActive === false || (changes.role && changes.role !== 'admin'))) {
    throw new ApiError(400, 'You cannot deactivate or demote your own account');
  }
  user.set(changes);
  await user.save();
  await audit(req.user, 'user.update', user._id);
  res.json(user);
};

// Deactivate instead of delete so past attempts keep their owner
exports.deactivateUser = async (req, res) => {
  const user = await findOr404(User, req.params.id);
  if (String(user._id) === String(req.user._id)) throw new ApiError(400, 'You cannot deactivate your own account');
  user.isActive = false;
  await user.save();
  await audit(req.user, 'user.deactivate', user._id);
  res.json(user);
};

exports.listDepartments = async (_req, res) => res.json(await Department.find().sort('name'));

exports.createDepartment = async (req, res) => {
  const department = await Department.create(pick(req.body, ['name', 'code']));
  await audit(req.user, 'department.create', department._id);
  res.status(201).json(department);
};

exports.updateDepartment = async (req, res) => {
  const department = await findOr404(Department, req.params.id);
  department.set(pick(req.body, ['name', 'code']));
  await department.save();
  await audit(req.user, 'department.update', department._id);
  res.json(department);
};

exports.getSecurityPolicy = async (_req, res) => res.json(await getPolicy());

exports.updateSecurityPolicy = async (req, res) => {
  const policy = await updatePolicy(req.body);
  await audit(req.user, 'policy.update', 'global');
  res.json(policy);
};

exports.listCourses = async (_req, res) => res.json(await Course.find().populate('teacherId', 'name email'));

exports.auditLogs = async (_req, res) =>
  res.json(await AuditLog.find().sort({ at: -1 }).limit(200).populate('actorId', 'name role'));
