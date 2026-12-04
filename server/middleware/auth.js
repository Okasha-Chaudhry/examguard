const jwt = require('jsonwebtoken');
const { queryOne } = require('../config/db');
const { httpError } = require('../utils/helpers');

// Find the user who owns this token
async function getUserFromToken(token) {
  let data;
  try {
    data = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw httpError(401, 'Please log in');
  }
  if (!Number.isInteger(data.userId)) throw httpError(401, 'Please log in again');
  const user = await queryOne('SELECT * FROM users WHERE id = $1', [data.userId]);
  if (!user || !user.isActive) throw httpError(401, 'Account is not active');
  // After logout or a password change the version goes up, so this older token is refused
  if ((data.tokenVersion || 0) !== user.tokenVersion) throw httpError(401, 'You were logged out. Please log in again');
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
