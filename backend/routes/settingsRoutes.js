const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const Settings = require('../models/Settings');

const router = express.Router();
router.use(authenticate);
router.get('/', async (_req, res) => { const settings = await Settings.findOne() || await Settings.create({ workingDays: [1, 2, 3, 4, 5], weeklyHolidays: [0] }); res.json({ settings }); });
router.put('/', authorize('ADMIN'), async (req, res) => { const allowed = ['organizationName','officeStartTime','officeEndTime','lateAfter','halfDayThresholdMinutes','minimumWorkingMinutes','workingDays','weeklyHolidays','timezone','gpsAccuracyLimit','geofenceEnabled','officeLatitude','officeLongitude','attendanceRadiusMeters','overnightShiftEnabled','adminEmail']; const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key))); let settings = await Settings.findOne(); settings = settings ? await Settings.findByIdAndUpdate(settings._id, updates, { new: true, runValidators: true }) : await Settings.create(updates); res.json({ settings }); });
module.exports = router;
