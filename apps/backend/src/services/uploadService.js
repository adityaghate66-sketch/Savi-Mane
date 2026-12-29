const crypto = require('node:crypto');
const { HttpError } = require('../utils/httpError');

/**
 * Returns a short-lived Cloudinary direct-upload signature. The API secret
 * never leaves the backend; the admin dashboard uploads the file directly to
 * Cloudinary using this signature. When credentials are absent we return an
 * honest 503 instead of faking an upload.
 */
function createCloudinaryUploadSignature({ folder } = {}) {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new HttpError(
      503,
      'UPLOADS_NOT_CONFIGURED',
      'Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to apps/backend/.env, or paste a secure image URL instead.'
    );
  }
  const requested = typeof folder === 'string' ? folder.trim() : '';
  const safeFolder = /^[a-zA-Z0-9/_-]{1,80}$/.test(requested) ? requested : 'savimane/food';
  const timestamp = Math.floor(Date.now() / 1000);
  // Cloudinary signs alphabetically sorted params followed by the API secret.
  const toSign = `folder=${safeFolder}&timestamp=${timestamp}`;
  const signature = crypto.createHash('sha1').update(`${toSign}${apiSecret}`).digest('hex');
  return {
    cloudName,
    apiKey,
    timestamp,
    folder: safeFolder,
    signature,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    maxBytes: 5 * 1024 * 1024,
  };
}

module.exports = { createCloudinaryUploadSignature };
