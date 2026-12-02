const jwt = require('jsonwebtoken');

const AUTH_SESSION_DURATION_SECONDS = 12 * 60 * 60;

function signToken(user) {
  return jwt.sign(
    { role: user.role },
    process.env.JWT_SECRET,
    { subject: String(user._id), expiresIn: AUTH_SESSION_DURATION_SECONDS },
  );
}

function getTokenExpiration(token) {
  const payload = jwt.decode(token);
  return payload?.exp ? payload.exp * 1000 : null;
}

function setAuthCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true';
  res.cookie('access_token', token, {
    httpOnly: true,
    secure,
    sameSite: process.env.COOKIE_SAMESITE || 'lax',
    maxAge: AUTH_SESSION_DURATION_SECONDS * 1000,
  });
}

module.exports = { signToken, getTokenExpiration, setAuthCookie };
