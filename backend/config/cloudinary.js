const cloudinary = require('cloudinary').v2;

if (process.env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

async function uploadDataUri(dataUri) {
  if (!process.env.CLOUDINARY_CLOUD_NAME) throw new Error('Cloudinary is not configured');
  const result = await cloudinary.uploader.upload(dataUri, { folder: 'worker-attendance/selfies', resource_type: 'image' });
  return result.secure_url;
}

module.exports = { uploadDataUri };
