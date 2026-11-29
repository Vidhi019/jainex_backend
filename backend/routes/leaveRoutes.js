const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const { body } = require('express-validator');
const c = require('../controllers/leaveController');

const router = express.Router();
router.use(authenticate);
router.post('/', [body('leaveType').isIn(['Casual Leave', 'Sick Leave', 'Emergency Leave', 'Unpaid Leave', 'Other']), body('startDate').isISO8601(), body('endDate').isISO8601(), body('reason').trim().isLength({ min: 3 })], c.applyLeave);
router.get('/my', c.myLeaves);
router.get('/all', authorize('ADMIN'), c.allLeaves);
router.get('/:id', c.getLeave);
router.patch('/:id/status', authorize('ADMIN'), c.updateLeaveStatus);

module.exports = router;
