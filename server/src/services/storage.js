const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const cloudinary = require('cloudinary').v2;
const env = require('../config/env');
const { ApiError } = require('../shared/utils');

const useCloudinary = Object.values(env.cloudinary).every(Boolean);
if (useCloudinary) cloudinary.config({ ...env.cloudinary, secure: true });

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const MAGIC = { jpeg: 'ffd8ff', png: '89504e47' };

function parseImage(dataUrl) {
  const m = typeof dataUrl === 'string' && /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new ApiError(400, 'image must be a base64 JPEG or PNG data URL');
  const buffer = Buffer.from(m[2], 'base64');
  if (!buffer.toString('hex', 0, 4).startsWith(MAGIC[m[1]])) throw new ApiError(400, 'File is not a valid image');
  return { buffer, ext: m[1] === 'jpeg' ? 'jpg' : 'png' };
}

// Uploads to Cloudinary when configured, otherwise saves to server/uploads for local development
async function storeSnapshot(dataUrl) {
  const { buffer, ext } = parseImage(dataUrl);
  if (useCloudinary) {
    const result = await cloudinary.uploader.upload(dataUrl, { folder: 'examguard/snapshots' });
    return { imageUrl: result.secure_url };
  }
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const localFile = `${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(UPLOAD_DIR, localFile), buffer);
  return { localFile };
}

module.exports = { storeSnapshot, UPLOAD_DIR, useCloudinary };
