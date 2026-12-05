const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const User = require('../models/User');
const Attendance = require('../models/Attendance');
const LeaveRequest = require('../models/LeaveRequest');
const Settings = require('../models/Settings');
const { startOfDay } = require('../utils/dates');
const { getAbsenceCutoffState, splitAttendanceByCheckInStatus } = require('../utils/attendanceStatus');

const router = express.Router();
router.use(authenticate);

router.get('/admin', authorize('ADMIN'), async (_req, res) => {
  const now = new Date();
  const today = startOfDay(now);
  const [employees, todayRecords, approvedLeaves, pendingLeaves, settings] = await Promise.all([
    User.find({ role: 'EMPLOYEE', isActive: true, deletedAt: null }).select('_id name mobile').lean(),
    Attendance.find({ attendanceDate: today }).populate('workerId', 'name mobile'),
    LeaveRequest.find({
      status: 'Approved',
      startDate: { $lte: now },
      endDate: { $gte: today },
    }).select('workerId').lean(),
    LeaveRequest.find({ status: 'Pending' })
      .populate('workerId', 'name mobile')
      .sort({ createdAt: -1 })
      .limit(5),
    Settings.findOne(),
  ]);

  const attendanceWorkerIds = new Set(
    todayRecords.map((record) => String(record.workerId?._id || record.workerId))
  );
  const leaveWorkerIds = new Set(approvedLeaves.map((leave) => String(leave.workerId)));
  const unmarkedEmployees = employees.filter((employee) => (
    !attendanceWorkerIds.has(String(employee._id))
    && !leaveWorkerIds.has(String(employee._id))
  ));
  const cutoff = getAbsenceCutoffState({
    timestamp: now,
    timeZone: settings?.timezone || 'Asia/Kolkata',
    officeEndTime: settings?.officeEndTime || '18:00',
    workingDays: settings?.workingDays?.length ? settings.workingDays : [1, 2, 3, 4, 5],
    weeklyHolidays: settings?.weeklyHolidays || [0],
  });
  const presentToday = todayRecords.filter((record) => (
    record.status === 'PRESENT' || record.status === 'LATE'
  )).length;
  const lateToday = todayRecords.filter((record) => record.isLate || record.status === 'LATE').length;
  const incompleteAttendance = todayRecords.filter((record) => (
    record.checkIn?.time && !record.checkOut?.time
  )).length;
  const { present: presentEmployees, late: lateCheckIns } = splitAttendanceByCheckInStatus(todayRecords);

  res.json({
    summary: {
      totalEmployees: employees.length,
      presentToday,
      absentToday: cutoff.cutoffReached ? unmarkedEmployees.length : 0,
      notMarkedToday: cutoff.cutoffReached ? 0 : unmarkedEmployees.length,
      absenceCutoffReached: cutoff.cutoffReached,
      lateToday,
      employeesOnLeave: leaveWorkerIds.size,
      incompleteAttendance,
    },
    absentEmployees: cutoff.cutoffReached ? unmarkedEmployees : [],
    notCheckedInEmployees: unmarkedEmployees,
    presentEmployees,
    lateCheckIns,
    recentCheckIns: todayRecords.filter((record) => record.checkIn).slice(-10),
    recentCheckOuts: todayRecords.filter((record) => record.checkOut).slice(-10),
    pendingLeaves,
  });
});

router.get('/employee', async (req, res) => {
  const today = startOfDay();
  const [todayAttendance, history, leaves] = await Promise.all([
    Attendance.findOne({
      workerId: req.user._id,
      $or: [
        { attendanceDate: today },
        { checkOut: { $exists: false } },
      ],
    }).sort({ attendanceDate: -1, updatedAt: -1 }),
    Attendance.find({ workerId: req.user._id }).sort({ attendanceDate: -1 }).limit(31),
    LeaveRequest.find({ workerId: req.user._id }).sort({ createdAt: -1 }).limit(20),
  ]);
  res.json({ todayAttendance, history, leaves });
});

module.exports = router;
