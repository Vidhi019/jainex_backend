const express = require('express');
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const { authenticate, authenticateSession } = require('../middleware/auth');
const controller = require('../controllers/authController');

const router = express.Router();
const passwordResetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });
router.post('/login', [body('email').trim().isEmail().normalizeEmail(), body('password').isLength({ min: 8 })], controller.login);
router.post('/forgot-password', passwordResetLimiter, [body('email').trim().isEmail().normalizeEmail()], controller.forgotPassword);
router.post('/reset-password', passwordResetLimiter, [body('token').isHexadecimal().isLength({ min: 64, max: 64 }), body('newPassword').isLength({ min: 10 })], controller.resetPassword);
router.post('/logout', authenticate, controller.logout);
router.get('/me', authenticateSession, controller.me);
router.post('/change-password', authenticate, [body('currentPassword').isLength({ min: 1 }), body('newPassword').isLength({ min: 10 })], controller.changePassword);

module.exports = router;
