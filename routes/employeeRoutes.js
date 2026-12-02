const express = require('express');
const { body } = require('express-validator');
const { authenticate, authorize } = require('../middleware/auth');
const c = require('../controllers/employeeController');

const router = express.Router();
router.use(authenticate, authorize('ADMIN'));
router.post('/', [
  body('name').trim().notEmpty(),
  body('mobile').trim().notEmpty(),
  body('pin').isString().matches(/^\d{4}$/).withMessage('PIN must be exactly 4 digits'),
  body('designation').optional().trim(),
  body('joiningDate').optional().isISO8601(),
  body('address').optional().trim(),
  body('profileImageUrl').optional().trim(),
], c.createEmployee);
router.post('/admins', [body('name').trim().notEmpty(), body('employeeId').trim().notEmpty(), body('email').trim().isEmail().normalizeEmail(), body('department').optional().trim().notEmpty()], c.createAdmin);
router.get('/', c.listEmployees);
router.get('/:id', c.getEmployee);
router.put('/:id', [
  body('name').optional().trim().notEmpty(),
  body('mobile').optional().trim(),
  body('designation').optional().trim(),
  body('joiningDate').optional({ checkFalsy: true }).isISO8601(),
  body('address').optional().trim(),
  body('profileImageUrl').optional().trim(),
  body('isActive').optional().isBoolean(),
], c.updateEmployee);
router.patch('/:id/status', [body('isActive').isBoolean()], c.setStatus);
router.post('/:id/reset-pin', c.resetPin);
router.delete('/:id', c.deleteEmployee);

module.exports = router;
