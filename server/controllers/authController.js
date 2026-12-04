// US-01: register and login
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { queryOne } = require('../config/db');
const { httpError, addAuditLog } = require('../utils/helpers');

function createToken(user) {
  return jwt.sign({ userId: user.id, tokenVersion: user.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '8h' });
}

// Never send passwordHash back to the client
function publicUser(user) {
  return {
    id: user.id, name: user.name, email: user.email, role: user.role,
    rollNo: user.rollNo, departmentId: user.departmentId, isActive: user.isActive,
  };
}

function cleanEmail(email) {
  return String(email).trim().toLowerCase();
}

// Anyone can register, but only as a student
async function register(req, res) {
  const { name, email, password, rollNo } = req.body;
  if (!name || !email || !password || !rollNo) throw httpError(400, 'name, email, password and rollNo are required');
  if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters');

  const passwordHash = await bcrypt.hash(String(password), 10);
  const user = await queryOne(
    `INSERT INTO users (name, email, roll_no, password_hash, role)
     VALUES ($1, $2, $3, $4, 'student') RETURNING *`,
    [name, cleanEmail(email), rollNo, passwordHash],
  );
  res.status(201).json({ token: createToken(user), user: publicUser(user) });
}

async function login(req, res) {
  const { email, password } = req.body;
  if (!email || !password) throw httpError(400, 'email and password are required');

  const user = await queryOne('SELECT * FROM users WHERE email = $1', [cleanEmail(email)]);
  if (!user || !user.isActive) throw httpError(401, 'Invalid email or password');

  const isCorrect = await bcrypt.compare(String(password), user.passwordHash);
  if (!isCorrect) throw httpError(401, 'Invalid email or password');

  await addAuditLog(user, 'login');
  res.json({ token: createToken(user), user: publicUser(user) });
}

function me(req, res) {
  res.json(publicUser(req.user));
}

// Logout: every token of this user stops working (on all devices)
async function logout(req, res) {
  await queryOne('UPDATE users SET token_version = token_version + 1 WHERE id = $1 RETURNING id', [req.user.id]);
  await addAuditLog(req.user, 'logout');
  res.json({ message: 'Logged out' });
}

// Edit own profile. Only the name: email, role and roll number are changed by the admin.
async function updateMe(req, res) {
  const name = String(req.body.name || '').trim();
  if (!name) throw httpError(400, 'name is required');
  const user = await queryOne('UPDATE users SET name = $1 WHERE id = $2 RETURNING *', [name, req.user.id]);
  res.json(publicUser(user));
}

// Change own password. Logs out the other devices and gives this device a new token.
async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) throw httpError(400, 'currentPassword and newPassword are required');
  if (String(newPassword).length < 8) throw httpError(400, 'Password must be at least 8 characters');

  const isCorrect = await bcrypt.compare(String(currentPassword), req.user.passwordHash);
  if (!isCorrect) throw httpError(400, 'Current password is wrong');

  const passwordHash = await bcrypt.hash(String(newPassword), 10);
  const user = await queryOne(
    'UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2 RETURNING *',
    [passwordHash, req.user.id],
  );
  await addAuditLog(user, 'changed password');
  res.json({ token: createToken(user), user: publicUser(user) });
}

module.exports = { register, login, me, logout, updateMe, changePassword, publicUser, cleanEmail };
