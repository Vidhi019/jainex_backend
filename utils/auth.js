const jwt = require('jsonwebtoken');

function signToken(user) {
  return jwt.sign({ role: user.role }, process.env.JWT_SECRET, { subject: String(user._id), expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
}

function setAuthCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true';
  res.cookie('access_token', token, {
    httpOnly: true,
    secure,
    sameSite: process.env.COOKIE_SAMESITE || 'lax',
    maxAge: 8 * 60 * 60 * 1000,
  });
}

module.exports = { signToken, setAuthCookie };
