// US-01: register and login
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { httpError, addAuditLog } = require('../utils/helpers');

function createToken(user) {
  return jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '8h' });
}

// Never send passwordHash back to the client
function publicUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role, rollNo: user.rollNo };
}

// Anyone can register, but only as a student
async function register(req, res) {
  const { name, email, password, rollNo } = req.body;
  if (!name || !email || !password || !rollNo) throw httpError(400, 'name, email, password and rollNo are required');
  if (String(password).length < 8) throw httpError(400, 'Password must be at least 8 characters');

  const passwordHash = await bcrypt.hash(String(password), 10);
  const user = await User.create({ name, email, rollNo, passwordHash, role: 'student' });
  res.status(201).json({ token: createToken(user), user: publicUser(user) });
}

async function login(req, res) {
  const { email, password } = req.body;
  if (!email || !password) throw httpError(400, 'email and password are required');

  // String() makes sure nobody can send a database query instead of an email
  const user = await User.findOne({ email: String(email).toLowerCase() });
  if (!user || !user.isActive) throw httpError(401, 'Invalid email or password');

  const isCorrect = await bcrypt.compare(String(password), user.passwordHash);
  if (!isCorrect) throw httpError(401, 'Invalid email or password');

  await addAuditLog(user, 'login');
  res.json({ token: createToken(user), user: publicUser(user) });
}

function me(req, res) {
  res.json(publicUser(req.user));
}

module.exports = { register, login, me, publicUser };
