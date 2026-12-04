// UC-05: admin manages users, departments, courses, security policy and logs
const bcrypt = require('bcryptjs');
const { query, queryOne } = require('../config/db');
const { publicUser, cleanEmail } = require('./authController');
const { VIOLATION_WEIGHTS } = require('../utils/constants');
const { httpError, getPolicy, addAuditLog } = require('../utils/helpers');

async function getUsers(req, res) {
  const users = await query('SELECT * FROM users ORDER BY id');
  res.json(users.map(publicUser));
}

// Admin creates teachers (and other admins or students)
async function createUser(req, res) {
  const { name, email, password, role, rollNo, departmentId } = req.body;
  if (!name || !email || !password || !role) throw httpError(400, 'name, email, password and role are required');
  if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters');

  const passwordHash = await bcrypt.hash(String(password), 10);
  const user = await queryOne(
    `INSERT INTO users (name, email, role, roll_no, department_id, password_hash)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [name, cleanEmail(email), role, rollNo, departmentId, passwordHash],
  );
  await addAuditLog(req.user, `created user ${user.email}`);
  res.status(201).json(publicUser(user));
}

// Change name or role, or block an account with isActive: false
async function updateUser(req, res) {
  const user = await queryOne('SELECT * FROM users WHERE id = $1', [req.params.id]);
  if (!user) throw httpError(404, 'User not found');
  if (user.id === req.user.id) throw httpError(400, 'You cannot change your own account here');

  const { name, email, role, isActive, rollNo, departmentId, password } = req.body;

  // A new password (e.g. the user forgot it) also logs the user out everywhere
  let passwordHash = null;
  if (password !== undefined) {
    if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters');
    passwordHash = await bcrypt.hash(String(password), 10);
  }

  // COALESCE keeps the old value when the new one is not sent (null)
  const updated = await queryOne(
    `UPDATE users SET name = COALESCE($1, name), email = COALESCE($2, email), role = COALESCE($3, role),
       is_active = COALESCE($4, is_active), roll_no = COALESCE($5, roll_no), department_id = COALESCE($6, department_id),
       password_hash = COALESCE($7, password_hash),
       token_version = token_version + (CASE WHEN $7::text IS NULL THEN 0 ELSE 1 END)
     WHERE id = $8 RETURNING *`,
    [name, email === undefined ? null : cleanEmail(email), role, isActive, rollNo, departmentId, passwordHash, user.id],
  );

  await addAuditLog(req.user, `updated user ${updated.email}${passwordHash ? ' (new password)' : ''}`);
  res.json(publicUser(updated));
}

// Delete a user. Users with exams, courses or submissions cannot be deleted: block them instead.
async function deleteUser(req, res) {
  const user = await queryOne('SELECT * FROM users WHERE id = $1', [req.params.id]);
  if (!user) throw httpError(404, 'User not found');
  if (user.id === req.user.id) throw httpError(400, 'You cannot delete your own account');

  try {
    await query('DELETE FROM users WHERE id = $1', [user.id]);
  } catch (err) {
    if (err.code === '23503') throw httpError(409, 'This user has data (courses, exams or submissions). Block the account instead.');
    throw err;
  }
  await addAuditLog(req.user, `deleted user ${user.email}`);
  res.json({ message: 'User deleted' });
}

async function getDepartments(req, res) {
  res.json(await query('SELECT * FROM departments ORDER BY name'));
}

async function createDepartment(req, res) {
  const { name, code } = req.body;
  const department = await queryOne(
    'INSERT INTO departments (name, code) VALUES ($1, $2) RETURNING *',
    [name, code],
  );
  await addAuditLog(req.user, `created department ${department.name}`);
  res.status(201).json(department);
}

async function updateDepartment(req, res) {
  const { name, code } = req.body;
  const department = await queryOne(
    'UPDATE departments SET name = COALESCE($1, name), code = COALESCE($2, code) WHERE id = $3 RETURNING *',
    [name, code, req.params.id],
  );
  if (!department) throw httpError(404, 'Department not found');
  await addAuditLog(req.user, `updated department ${department.name}`);
  res.json(department);
}

async function deleteDepartment(req, res) {
  let department;
  try {
    department = await queryOne('DELETE FROM departments WHERE id = $1 RETURNING *', [req.params.id]);
  } catch (err) {
    if (err.code === '23503') throw httpError(409, 'Users or courses are still in this department. Move them first.');
    throw err;
  }
  if (!department) throw httpError(404, 'Department not found');
  await addAuditLog(req.user, `deleted department ${department.name}`);
  res.json({ message: 'Department deleted' });
}

async function getAllCourses(req, res) {
  const courses = await query(
    `SELECT c.*, u.name AS teacher_name, u.email AS teacher_email
     FROM courses c JOIN users u ON u.id = c.teacher_id
     ORDER BY c.id`,
  );
  res.json(courses);
}

async function getAuditLogs(req, res) {
  const logs = await query(
    `SELECT l.*, u.name AS user_name, u.role AS user_role
     FROM audit_logs l LEFT JOIN users u ON u.id = l.user_id
     ORDER BY l.at DESC LIMIT 100`,
  );
  res.json(logs);
}

async function getSecurityPolicy(req, res) {
  res.json(await getPolicy());
}

// A list of names in lowercase, without empty or repeated entries
function cleanList(list, name, clean) {
  if (!Array.isArray(list) || !list.every((item) => typeof item === 'string')) {
    throw httpError(400, `${name} must be a list of text`);
  }
  const cleaned = list.map((item) => clean(item.trim().toLowerCase())).filter(Boolean);
  return [...new Set(cleaned)];
}

async function updateSecurityPolicy(req, res) {
  const policy = await getPolicy();
  const {
    violationWeights, mediumRiskScore, highRiskScore, defaultMaxViolations, bannedApps, bannedSites, closeBannedApps,
  } = req.body;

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

  // Allow / ban lists: send the whole new list (to allow an app, leave it out of bannedApps)
  if (bannedApps !== undefined) policy.bannedApps = cleanList(bannedApps, 'bannedApps', (app) => app.replace(/\.exe$/, ''));
  if (bannedSites !== undefined) {
    policy.bannedSites = cleanList(bannedSites, 'bannedSites', (site) => site.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]);
  }
  if (closeBannedApps !== undefined) {
    if (typeof closeBannedApps !== 'boolean') throw httpError(400, 'closeBannedApps must be true or false');
    policy.closeBannedApps = closeBannedApps;
  }

  await queryOne(
    `UPDATE settings SET violation_weights = $1, medium_risk_score = $2, high_risk_score = $3, default_max_violations = $4,
       banned_apps = $5, banned_sites = $6, close_banned_apps = $7
     WHERE key = 'global'`,
    [JSON.stringify(policy.violationWeights), policy.mediumRiskScore, policy.highRiskScore, policy.defaultMaxViolations,
      JSON.stringify(policy.bannedApps), JSON.stringify(policy.bannedSites), policy.closeBannedApps],
  );
  await addAuditLog(req.user, 'updated security policy');
  res.json(await getPolicy());
}

module.exports = {
  getUsers, createUser, updateUser, deleteUser, getDepartments, createDepartment, updateDepartment, deleteDepartment,
  getAllCourses, getAuditLogs, getSecurityPolicy, updateSecurityPolicy,
};
