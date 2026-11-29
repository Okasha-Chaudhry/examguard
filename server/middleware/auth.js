const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { httpError } = require('../utils/helpers');

// Find the user who owns this token
async function getUserFromToken(token) {
  let data;
  try {
    data = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw httpError(401, 'Please log in');
  }
  const user = await User.findById(data.userId);
  if (!user || !user.isActive) throw httpError(401, 'Account is not active');
  return user;
}

// Runs before protected routes. The token comes in the header: Authorization: Bearer <token>
async function protect(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.replace('Bearer ', '');
  req.user = await getUserFromToken(token);
  next();
}

// Allow only the given roles, e.g. allowRoles('teacher', 'admin')
function allowRoles(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) throw httpError(403, 'You are not allowed to do this');
    next();
  };
}

module.exports = { protect, allowRoles, getUserFromToken };
