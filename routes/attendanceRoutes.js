const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const c = require('../controllers/attendanceController');

const router = express.Router();
router.use(authenticate);
router.post('/check-in', c.checkIn);
router.post('/check-out', c.checkOut);
router.post('/location', authorize('EMPLOYEE'), c.updateLiveLocation);
router.get('/my', c.myAttendance);
router.get('/all', authorize('ADMIN'), c.allAttendance);
router.get('/reports', authorize('ADMIN'), c.reports);
router.get('/export/excel', authorize('ADMIN'), c.exportExcel);
router.get('/:id', c.getAttendance);

module.exports = router;
