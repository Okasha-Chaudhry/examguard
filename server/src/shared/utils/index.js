const crypto = require('crypto');
const mongoose = require('mongoose');

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isId = (v) => typeof v === 'string' && mongoose.isValidObjectId(v);

// Copy only allowed fields from a request body (prevents mass assignment)
const pick = (obj = {}, keys) =>
  Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

// Ensure each listed field is a non-empty string (also blocks query-operator injection)
function requireStrings(body = {}, keys) {
  for (const k of keys) {
    if (typeof body[k] !== 'string' || !body[k].trim()) throw new ApiError(400, `${k} is required`);
  }
}

async function findOr404(Model, id, label = Model.modelName) {
  const doc = isId(String(id)) ? await Model.findById(id) : null;
  if (!doc) throw new ApiError(404, `${label} not found`);
  return doc;
}

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomCode = (len = 6) =>
  Array.from({ length: len }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');

module.exports = { ApiError, isId, pick, requireStrings, findOr404, shuffle, randomCode };
