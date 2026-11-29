// UC-05: admin manages users, departments, courses, security policy and logs
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Department = require('../models/Department');
const Course = require('../models/Course');
const AuditLog = require('../models/AuditLog');
const { publicUser } = require('./authController');
const { VIOLATION_WEIGHTS } = require('../utils/constants');
const { httpError, getPolicy, addAuditLog } = require('../utils/helpers');

async function getUsers(req, res) {
  const users = await User.find().select('-passwordHash');
  res.json(users);
}

// Admin creates teachers (and other admins or students)
async function createUser(req, res) {
  const { name, email, password, role, rollNo, departmentId } = req.body;
  if (!name || !email || !password || !role) throw httpError(400, 'name, email, password and role are required');
  if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters');

  const passwordHash = await bcrypt.hash(String(password), 10);
  const user = await User.create({ name, email, role, rollNo, departmentId, passwordHash });
  await addAuditLog(req.user, `created user ${user.email}`);
  res.status(201).json(publicUser(user));
}

// Change name or role, or block an account with isActive: false
async function updateUser(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) throw httpError(404, 'User not found');
  if (String(user._id) === String(req.user._id)) throw httpError(400, 'You cannot change your own account here');

  const { name, role, isActive } = req.body;
  if (name !== undefined) user.name = name;
  if (role !== undefined) user.role = role;
  if (isActive !== undefined) user.isActive = isActive;
  await user.save();

  await addAuditLog(req.user, `updated user ${user.email}`);
  res.json(publicUser(user));
}

async function getDepartments(req, res) {
  res.json(await Department.find());
}

async function createDepartment(req, res) {
  const { name, code } = req.body;
  const department = await Department.create({ name, code });
  await addAuditLog(req.user, `created department ${department.name}`);
  res.status(201).json(department);
}

async function getAllCourses(req, res) {
  res.json(await Course.find().populate('teacherId', 'name email'));
}

async function getAuditLogs(req, res) {
  const logs = await AuditLog.find().sort({ at: -1 }).limit(100).populate('userId', 'name role');
  res.json(logs);
}

async function getSecurityPolicy(req, res) {
  res.json(await getPolicy());
}

async function updateSecurityPolicy(req, res) {
  const policy = await getPolicy();
  const { violationWeights, mediumRiskScore, highRiskScore, defaultMaxViolations } = req.body;

  if (violationWeights) {
    for (const type in violationWeights) {
      const weight = violationWeights[type];
      if (!(type in VIOLATION_WEIGHTS)) throw httpError(400, `Unknown violation type: ${type}`);
      if (typeof weight !== 'number' || weight < 0) throw httpError(400, 'Weight must be a positive number');
    }
    policy.violationWeights = { ...policy.violationWeights, ...violationWeights };
  }
  if (mediumRiskScore !== undefined) policy.mediumRiskScore = mediumRiskScore;
  if (highRiskScore !== undefined) policy.highRiskScore = highRiskScore;
  if (defaultMaxViolations !== undefined) policy.defaultMaxViolations = defaultMaxViolations;

  if (policy.mediumRiskScore >= policy.highRiskScore) {
    throw httpError(400, 'mediumRiskScore must be lower than highRiskScore');
  }

  await policy.save();
  await addAuditLog(req.user, 'updated security policy');
  res.json(policy);
}

module.exports = {
  getUsers, createUser, updateUser, getDepartments, createDepartment,
  getAllCourses, getAuditLogs, getSecurityPolicy, updateSecurityPolicy,
};
