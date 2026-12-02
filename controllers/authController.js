const { validationResult } = require('express-validator');
const crypto = require('crypto');
const User = require('../models/User');
const { signToken, getTokenExpiration, setAuthCookie } = require('../utils/auth');
const { sendNotification } = require('../services/notificationService');

function sanitizedValidationErrors(result) {
  return result.array().map(({ type, msg, path, location }) => ({ type, msg, path, location }));
}

async function login(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: sanitizedValidationErrors(errors) });

  let user;
  if (req.body.mobile !== undefined) {
    const users = await User.find({
      mobile: String(req.body.mobile).trim(),
      role: 'EMPLOYEE',
      isActive: true,
    }).select('+pin').limit(2);
    user = users.length === 1 ? users[0] : null;
    if (!user?.pin || !(await user.comparePin(String(req.body.pin)))) {
      return res.status(401).json({ message: 'Invalid mobile number or PIN' });
    }
  } else {
    user = await User.findOne({
      email: String(req.body.email).toLowerCase().trim(),
      role: 'ADMIN',
      isActive: true,
    }).select('+password');
    if (!user || !(await user.comparePassword(req.body.password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
  }

  const token = signToken(user);
  setAuthCookie(res, token);
  res.json({
    user: { id: user._id, name: user.name, role: user.role, mustChangePassword: user.mustChangePassword },
    expiresAt: getTokenExpiration(token),
  });
}

function logout(_req, res) {
  res.clearCookie('access_token');
  res.json({ message: 'Logged out successfully' });
}

async function me(req, res) {
  if (!req.user) return res.json({ user: null, expiresAt: null });
  const user = await User.findById(req.user._id).select('-password');
  res.json({ user, expiresAt: user ? req.authExpiresAt : null });
}

async function changePassword(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: sanitizedValidationErrors(errors) });

  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(req.body.currentPassword))) return res.status(400).json({ message: 'Current password is incorrect' });
  if (req.body.newPassword.length < 10) return res.status(400).json({ message: 'New password must be at least 10 characters' });

  user.password = req.body.newPassword;
  user.mustChangePassword = false;
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  await user.save();
  res.json({ message: 'Password changed successfully' });
}

async function forgotPassword(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: sanitizedValidationErrors(errors) });

  const email = String(req.body.email).trim().toLowerCase();
  const user = await User.findOne({ email, role: 'ADMIN', isActive: true });
  if (user) {
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.passwordResetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.passwordResetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const resetUrl = new URL('/reset-password', process.env.FRONTEND_URL || 'http://localhost:5173');
    resetUrl.searchParams.set('token', resetToken);
    const html = `<div style="font-family:Arial,sans-serif"><h2>Password reset</h2><p>A password reset was requested for your Worker Attendance account.</p><p><a href="${resetUrl.toString()}">Reset your password</a></p><p>This link expires in 15 minutes. If you did not request this, you can ignore this email.</p></div>`;
    await sendNotification({
      type: 'PASSWORD_RESET',
      recipient: user.email,
      subject: 'Reset your Worker Attendance password',
      html,
      payload: { userId: user._id },
    });
  }

  res.json({ message: 'If an active account matches that email, a password reset link will be sent.' });
}

async function resetPassword(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: sanitizedValidationErrors(errors) });

  const tokenHash = crypto.createHash('sha256').update(req.body.token).digest('hex');
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() },
    role: 'ADMIN',
    isActive: true,
  }).select('+passwordResetTokenHash +passwordResetExpiresAt');
  if (!user) return res.status(400).json({ message: 'This password reset link is invalid or expired. Request a new one.' });

  user.password = req.body.newPassword;
  user.mustChangePassword = false;
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  await user.save();
  res.json({ message: 'Password reset successfully. You can now sign in.' });
}

module.exports = { login, logout, me, changePassword, forgotPassword, resetPassword };
