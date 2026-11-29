const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const { ApiError, requireStrings } = require('../shared/utils');
const audit = require('../services/audit');

function issueToken(res, user, status = 200) {
  const token = jwt.sign({ sub: String(user._id), role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  res.cookie('token', token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    maxAge: 8 * 60 * 60 * 1000,
  });
  res.status(status).json({ token, user });
}

// Public sign-up creates students only; teachers and admins are created by an admin
exports.register = async (req, res) => {
  requireStrings(req.body, ['name', 'email', 'password', 'rollNo']);
  const { name, email, password, rollNo } = req.body;
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters');
  const user = await User.create({ name, email, rollNo, role: 'student', passwordHash: await User.hashPassword(password) });
  await audit(user, 'user.register', user._id);
  issueToken(res, user, 201);
};

exports.login = async (req, res) => {
  requireStrings(req.body, ['email', 'password']);
  const user = await User.findOne({ email: req.body.email.toLowerCase().trim() }).select('+passwordHash');
  if (!user || !user.isActive || !(await user.checkPassword(req.body.password))) {
    throw new ApiError(401, 'Invalid email or password');
  }
  await audit(user, 'user.login', user._id);
  issueToken(res, user);
};

exports.logout = (_req, res) => res.clearCookie('token').json({ message: 'Logged out' });

exports.me = (req, res) => res.json({ user: req.user });
