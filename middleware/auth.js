const jwt = require('jsonwebtoken');
const User = require('../models/User');

async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.access_token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    if (!token) return res.status(401).json({ message: 'Authentication required' });

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) return res.status(401).json({ message: 'Invalid or inactive account' });

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Session expired or invalid' });
  }
}

async function authenticateSession(req, res, next) {
  const token = req.cookies?.access_token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
  if (!token) {
    req.user = null;
    req.authExpiresAt = null;
    return next();
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
    req.authExpiresAt = payload.exp ? payload.exp * 1000 : null;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      req.user = null;
      req.authExpiresAt = null;
      return next();
    }
    return next(error);
  }

  try {
    req.user = await User.findById(payload.sub);
    if (!req.user?.isActive) req.user = null;
    return next();
  } catch (error) {
    return next(error);
  }
}

function authorize(...roles) {
  return (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'Forbidden' });
}

module.exports = { authenticate, authenticateSession, authorize };
