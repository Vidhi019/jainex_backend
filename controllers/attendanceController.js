const ExcelJS = require('exceljs');
const Attendance = require('../models/Attendance');
const Settings = require('../models/Settings');
const User = require('../models/User');
const LeaveRequest = require('../models/LeaveRequest');
const AuditLog = require('../models/AuditLog');
const { uploadDataUri } = require('../config/cloudinary');
const { sendNotification } = require('../services/notificationService');
const { startOfDay, formatMinutes } = require('../utils/dates');
const {
  getCheckInStatus,
  isAttendanceIncomplete,
  calculateWorkingMinutes,
  calculateAttendanceOvertime,
  getAbsenceCutoffState,
} = require('../utils/attendanceStatus');
const { distanceMeters, isOutsideGeofence } = require('../utils/geofence');
const {
  formatEmailDate,
  formatEmailDateTime,
  buildLocationDetails,
  buildAttendanceEmail,
  buildAttendanceSelfieAttachment,
} = require('../utils/notificationFormat');

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function applyCalculatedOvertime(records) {
  records.forEach((record) => {
    if (record.totalWorkingMinutes == null) return;
    const overtime = calculateAttendanceOvertime(record);
    record.isOvertime = overtime.isOvertime;
    record.overtimeMinutes = overtime.overtimeMinutes;
  });
}

async function appendCurrentAbsentEmployees(records, { now = new Date(), startDate, endDate, status, search } = {}) {
  if (status && status !== 'ABSENT') return records;

  const today = startOfDay(now);
  const todayKey = today.toISOString().slice(0, 10);
  if ((startDate && String(startDate).slice(0, 10) > todayKey)
    || (endDate && String(endDate).slice(0, 10) < todayKey)) return records;

  const settings = await Settings.findOne();
  const cutoff = getAbsenceCutoffState({
    timestamp: now,
    timeZone: settings?.timezone || 'Asia/Kolkata',
    absenceCutoffTime: '13:00',
    workingDays: settings?.workingDays?.length ? settings.workingDays : [1, 2, 3, 4, 5],
    weeklyHolidays: settings?.weeklyHolidays || [0],
  });
  if (!cutoff.cutoffReached) return records;

  const [employees, todayRecords, approvedLeaves] = await Promise.all([
    User.find({ role: 'EMPLOYEE', isActive: { $ne: false }, deletedAt: null }).select('_id name mobile designation').lean(),
    Attendance.find({ attendanceDate: today }).select('workerId').lean(),
    LeaveRequest.find({
      status: 'Approved',
      startDate: { $lte: now },
      endDate: { $gte: today },
    }).select('workerId').lean(),
  ]);
  const markedIds = new Set(todayRecords.map((record) => String(record.workerId)));
  const leaveIds = new Set(approvedLeaves.map((leave) => String(leave.workerId)));
  const searchPattern = search
    ? new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    : null;
  const absentRecords = employees
    .filter((employee) => !markedIds.has(String(employee._id))
      && !leaveIds.has(String(employee._id))
      && (!searchPattern || searchPattern.test(employee.name) || searchPattern.test(employee.mobile || '')))
    .map((employee) => ({
      _id: `absent-${employee._id}-${todayKey}`,
      workerId: employee,
      attendanceDate: today,
      checkIn: null,
      checkOut: null,
      totalWorkingMinutes: null,
      status: 'ABSENT',
      isLate: false,
      isOvertime: false,
      overtimeMinutes: 0,
    }));

  return records.concat(absentRecords);
}

function validLocation(body) {
  const latitude = Number(body.latitude), longitude = Number(body.longitude), accuracy = Number(body.accuracy);
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 && Number.isFinite(accuracy) && accuracy >= 0;
}

async function geofenceCheck(body) {
  const settings = await Settings.findOne();
  if (!settings?.geofenceEnabled) return;
  if (!Number.isFinite(settings.officeLatitude) || !Number.isFinite(settings.officeLongitude)) {
    throw Object.assign(new Error('Office geofence is not configured'), { status: 400 });
  }
  const distance = distanceMeters(
    settings.officeLatitude,
    settings.officeLongitude,
    Number(body.latitude),
    Number(body.longitude),
  );
  if (distance > settings.attendanceRadiusMeters) throw Object.assign(new Error('You are outside the configured office geofence'), { status: 400 });
}

async function updateLiveLocation(req, res) {
  try {
    if (!validLocation(req.body)) return res.status(400).json({ message: 'Valid GPS coordinates and accuracy are required' });

    const settings = await Settings.findOne();
    if (!settings?.geofenceEnabled) return res.json({ tracking: false });
    if (!Number.isFinite(settings.officeLatitude) || !Number.isFinite(settings.officeLongitude)) {
      return res.status(400).json({ message: 'Office geofence is not configured' });
    }

    const attendance = await Attendance.findOne({
      workerId: req.user._id,
      checkIn: { $exists: true },
      checkOut: { $exists: false },
    });
    if (!attendance) return res.json({ tracking: false });

    const now = new Date();
    const location = {
      time: now,
      latitude: Number(req.body.latitude),
      longitude: Number(req.body.longitude),
      accuracy: Number(req.body.accuracy),
    };
    const outsideGeofence = isOutsideGeofence(location, settings);
    const shouldNotify = outsideGeofence && !attendance.geofenceExitNotifiedAt;

    attendance.lastLocation = location;
    attendance.outsideGeofence = outsideGeofence;
    attendance.outsideGeofenceSince = outsideGeofence
      ? attendance.outsideGeofenceSince || now
      : undefined;
    if (shouldNotify) attendance.geofenceExitNotifiedAt = now;
    await attendance.save();

    if (shouldNotify) {
      const distance = Math.round(distanceMeters(
        settings.officeLatitude,
        settings.officeLongitude,
        location.latitude,
        location.longitude,
      ));
      const timeZone = settings.timezone || 'Asia/Kolkata';
      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`;
      const html = `<div style="font-family:Arial,sans-serif;color:#0f172a"><h2>Employee left the office area</h2><p><strong>${escapeHtml(req.user.name)}</strong> is outside the configured attendance radius during an active shift.</p><p>Estimated distance from office: ${distance} m (radius: ${settings.attendanceRadiusMeters} m). GPS accuracy: ±${Math.round(location.accuracy)} m.</p><p>Reported at ${escapeHtml(formatEmailDateTime(now, timeZone))}.</p><p><a href="${mapUrl}">View latest location in Google Maps</a></p></div>`;

      sendNotification({
        type: 'GEOFENCE_EXIT',
        recipient: settings.adminEmail || process.env.ADMIN_EMAIL,
        subject: `Employee outside office area - ${req.user.name}`,
        html,
        payload: { attendanceId: attendance._id, workerId: req.user._id, distanceMeters: distance },
      }).catch((error) => console.error('Failed to queue geofence notification:', error.message));
    }

    res.json({
      tracking: true,
      outsideGeofence,
      lastLocation: location,
    });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
}

async function checkIn(req, res) {
  try {
    if (!req.body.selfie || !req.body.selfie.startsWith('data:image/')) return res.status(400).json({ message: 'A live camera selfie is required' });
    if (!validLocation(req.body)) return res.status(400).json({ message: 'Valid GPS coordinates and accuracy are required' });
    await geofenceCheck(req.body);
    const today = startOfDay();
    const openAttendance = await Attendance.findOne({
      workerId: req.user._id,
      checkIn: { $exists: true },
      checkOut: { $exists: false },
    });
    if (openAttendance) return res.status(409).json({ message: 'You are already checked in' });

    const selfieUrl = await uploadDataUri(req.body.selfie);
    const now = new Date();
    const settings = await Settings.findOne();
    const sessionLocation = { time: now, selfieUrl, latitude: Number(req.body.latitude), longitude: Number(req.body.longitude), accuracy: Number(req.body.accuracy) };
    let attendance = await Attendance.findOne({ workerId: req.user._id, attendanceDate: today });

    if (attendance) {
      attendance.sessions = attendance.sessions?.length
        ? [...attendance.sessions, { checkIn: sessionLocation }]
        : attendance.checkOut?.time
          ? [{ checkIn: attendance.checkIn, checkOut: attendance.checkOut }, { checkIn: sessionLocation }]
          : [{ checkIn: attendance.checkIn }, { checkIn: sessionLocation }];
      attendance.checkOut = undefined;
      await attendance.save();
    } else {
      const status = getCheckInStatus(now, settings?.lateAfter, settings?.timezone);
      const isLate = status === 'LATE';
      attendance = await Attendance.create({
        workerId: req.user._id,
        attendanceDate: today,
        checkIn: sessionLocation,
        sessions: [{ checkIn: sessionLocation }],
        status,
        isLate,
      });
    }

    const timeZone = settings?.timezone || 'Asia/Kolkata';
    const dateTime = formatEmailDateTime(now, timeZone);
    const location = buildLocationDetails(req.body);
    const html = buildAttendanceEmail({
      title: 'Employee Check-in',
      employee: { name: escapeHtml(req.user.name) },
      dateTime: escapeHtml(dateTime),
      location,
      selfieUrl,
    });
    sendNotification({
      type: 'CHECK_IN',
      recipient: settings?.adminEmail || process.env.ADMIN_EMAIL,
      subject: `Employee Check-in - ${req.user.name} - ${formatEmailDate(now, timeZone)}`,
      html,
      payload: { attendanceId: attendance._id },
      attachments: [buildAttendanceSelfieAttachment(selfieUrl)],
    });
    res.status(201).json({ attendance });
  } catch (error) { res.status(error.status || 500).json({ message: error.message }); }
}

async function checkOut(req, res) {
  try {
    if (!req.body.selfie || !req.body.selfie.startsWith('data:image/')) return res.status(400).json({ message: 'A live camera selfie is required' });
    if (!validLocation(req.body)) return res.status(400).json({ message: 'Valid GPS coordinates and accuracy are required' });
    const attendance = await Attendance.findOne({
      workerId: req.user._id,
      checkIn: { $exists: true },
      checkOut: { $exists: false },
    });
    if (!attendance?.checkIn?.time) return res.status(400).json({ message: 'Check-in is required before check-out' });
    await geofenceCheck(req.body);

    const selfieUrl = await uploadDataUri(req.body.selfie);
    const now = new Date();
    const settings = await Settings.findOne();
    const sessionLocation = { time: now, selfieUrl, latitude: Number(req.body.latitude), longitude: Number(req.body.longitude), accuracy: Number(req.body.accuracy) };

    if (attendance.sessions?.length) {
      const openSessionIndex = attendance.sessions.findIndex((session) => (
        session.checkIn?.time && !session.checkOut?.time
      ));
      if (openSessionIndex === -1) return res.status(400).json({ message: 'No active check-in session found' });
      attendance.sessions[openSessionIndex].checkOut = sessionLocation;
    } else {
      attendance.sessions = [{ checkIn: attendance.checkIn, checkOut: sessionLocation }];
    }

    attendance.checkOut = sessionLocation;
    attendance.totalWorkingMinutes = calculateWorkingMinutes(attendance);
    const overtime = calculateAttendanceOvertime(attendance);
    attendance.isOvertime = overtime.isOvertime;
    attendance.overtimeMinutes = overtime.overtimeMinutes;
    attendance.status = attendance.isLate ? 'LATE' : 'PRESENT';
    await attendance.save();

    const timeZone = settings?.timezone || 'Asia/Kolkata';
    const dateTime = formatEmailDateTime(now, timeZone);
    const emailLocation = buildLocationDetails(req.body);
    const html = buildAttendanceEmail({
      title: 'Employee Check-out',
      employee: { name: escapeHtml(req.user.name) },
      dateTime: `${escapeHtml(dateTime)}<br><strong>Check-in:</strong> ${escapeHtml(formatEmailDateTime(attendance.checkIn.time, timeZone))}`,
      location: emailLocation,
      selfieUrl,
      total: formatMinutes(attendance.totalWorkingMinutes),
    });
    sendNotification({
      type: 'CHECK_OUT',
      recipient: settings?.adminEmail || process.env.ADMIN_EMAIL,
      subject: `Employee Check-out - ${req.user.name} - ${formatEmailDate(now, timeZone)}`,
      html,
      payload: { attendanceId: attendance._id },
      attachments: [buildAttendanceSelfieAttachment(selfieUrl)],
    });
    res.json({ attendance });
  } catch (error) { res.status(error.status || 500).json({ message: error.message }); }
}

async function myAttendance(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 31, 1), 100);
  const filter = { workerId: req.user._id }; if (req.query.startDate || req.query.endDate) filter.attendanceDate = { ...(req.query.startDate ? { $gte: new Date(req.query.startDate) } : {}), ...(req.query.endDate ? { $lte: new Date(req.query.endDate) } : {}) };
  const [records, total] = await Promise.all([Attendance.find(filter).sort({ attendanceDate: -1 }).skip((page - 1) * limit).limit(limit), Attendance.countDocuments(filter)]);
  applyCalculatedOvertime(records);
  res.json({ records, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

async function allAttendance(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1); const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100); const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.mobile) { const employee = await User.findOne({ mobile: req.query.mobile, role: 'EMPLOYEE' }); if (employee) filter.workerId = employee._id; else return res.json({ records: [], pagination: { page, limit, total: 0, pages: 0 } }); }
  if (req.query.startDate || req.query.endDate) filter.attendanceDate = { ...(req.query.startDate ? { $gte: new Date(req.query.startDate) } : {}), ...(req.query.endDate ? { $lte: new Date(req.query.endDate) } : {}) };
  const [records, total] = await Promise.all([Attendance.find(filter).populate('workerId', 'name mobile designation').sort({ attendanceDate: -1 }).skip((page - 1) * limit).limit(limit), Attendance.countDocuments(filter)]);
  applyCalculatedOvertime(records);
  res.json({ records, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

async function getAttendance(req, res) {
  const attendance = await Attendance.findById(req.params.id).populate('workerId', 'name mobile designation');
  if (!attendance) return res.status(404).json({ message: 'Attendance record not found' });
  if (req.user.role !== 'ADMIN' && String(attendance.workerId._id) !== String(req.user._id)) return res.status(403).json({ message: 'Forbidden' });
  applyCalculatedOvertime([attendance]);
  res.json({ attendance });
}

async function reports(req, res) {
  const records = await Attendance.find().populate('workerId', 'name mobile designation');
  const reportRecords = await appendCurrentAbsentEmployees(records);
  applyCalculatedOvertime(reportRecords);
  res.json({ records: reportRecords });
}

async function exportExcel(req, res) {
  const filter = {}; if (req.query.startDate) filter.attendanceDate = { $gte: new Date(req.query.startDate) }; if (req.query.endDate) filter.attendanceDate = { ...filter.attendanceDate, $lte: new Date(req.query.endDate) }; if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const search = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const workers = await User.find({
      role: 'EMPLOYEE',
      $or: [{ name: new RegExp(search, 'i') }, { mobile: new RegExp(search, 'i') }],
    }).select('_id');
    filter.workerId = { $in: workers.map((worker) => worker._id) };
  }
  const attendanceRecords = await Attendance.find(filter).populate('workerId', 'name mobile designation');
  const records = await appendCurrentAbsentEmployees(attendanceRecords, {
    startDate: req.query.startDate,
    endDate: req.query.endDate,
    status: req.query.status,
    search: req.query.search,
  });
  const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet('DAILY ATTENDANCE');
  sheet.columns = [{ header: 'Sr. No.' }, { header: 'Employee Name' }, { header: 'Mobile' }, { header: 'Designation' }, { header: 'Date' }, { header: 'Check-in Time' }, { header: 'Check-out Date/Time' }, { header: 'Total Working Hours' }, { header: 'Overtime Hours' }, { header: 'Attendance Status' }];
  records.forEach((record, i) => {
    const status = isAttendanceIncomplete(record) ? `${record.status} (INCOMPLETE)` : record.status;
    const overtime = calculateAttendanceOvertime(record);
    const overtimeMinutes = overtime.overtimeMinutes;
    sheet.addRow([i + 1, record.workerId?.name, record.workerId?.mobile, record.workerId?.designation, record.attendanceDate, record.checkIn?.time, record.checkOut?.time, formatMinutes(record.totalWorkingMinutes), overtimeMinutes ? formatMinutes(overtimeMinutes) : '00:00', status]);
  });
  sheet.getRow(1).font = { bold: true }; sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } }; sheet.autoFilter = { from: 'A1', to: 'J1' }; sheet.views = [{ state: 'frozen', ySplit: 1 }]; sheet.columns.forEach((col) => { col.width = 20; });

  const employeeMap = new Map();
  records.forEach((record) => {
    const id = String(record.workerId?._id || record.workerId);
    const summary = employeeMap.get(id) || { employee: record.workerId, present: 0, absent: 0, leave: 0, late: 0, incomplete: 0, minutes: 0, workingDays: 0 };
    summary.workingDays += 1;
    if (record.status === 'PRESENT' || record.status === 'LATE') summary.present += 1;
    if (record.status === 'ABSENT') summary.absent += 1;
    if (record.status === 'ON_LEAVE') summary.leave += 1;
    if (record.status === 'INCOMPLETE' || isAttendanceIncomplete(record)) summary.incomplete += 1;
    if (record.isLate || record.status === 'LATE') summary.late += 1;
    summary.minutes += record.totalWorkingMinutes || 0;
    employeeMap.set(id, summary);
  });
  const summarySheet = workbook.addWorksheet('EMPLOYEE SUMMARY');
  summarySheet.columns = [{ header: 'Employee Name' }, { header: 'Mobile' }, { header: 'Total Working Days' }, { header: 'Present Days' }, { header: 'Absent Days' }, { header: 'Leave Days' }, { header: 'Late Days' }, { header: 'Incomplete Days' }, { header: 'Total Working Hours' }, { header: 'Average Working Hours' }];
  employeeMap.forEach((item) => summarySheet.addRow([item.employee?.name, item.employee?.mobile, item.workingDays, item.present, item.absent, item.leave, item.late, item.incomplete, formatMinutes(item.minutes), formatMinutes(item.present ? Math.round(item.minutes / item.present) : 0)]));
  summarySheet.getRow(1).font = { bold: true }; summarySheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } }; summarySheet.views = [{ state: 'frozen', ySplit: 1 }]; summarySheet.columns.forEach((col) => { col.width = 21; });

  const dailySheet = workbook.addWorksheet('DAILY SUMMARY');
  dailySheet.columns = [{ header: 'Date' }, { header: 'Total Employees' }, { header: 'Present' }, { header: 'Absent' }, { header: 'On Leave' }, { header: 'Late' }, { header: 'Incomplete' }];
  const dailyMap = new Map();
  records.forEach((record) => {
    const key = record.attendanceDate.toISOString().slice(0, 10);
    const day = dailyMap.get(key) || { total: 0, present: 0, absent: 0, leave: 0, late: 0, incomplete: 0 };
    day.total += 1; if (record.status === 'PRESENT' || record.status === 'LATE') day.present += 1; if (record.status === 'ABSENT') day.absent += 1; if (record.status === 'ON_LEAVE') day.leave += 1; if (record.isLate || record.status === 'LATE') day.late += 1; if (record.status === 'INCOMPLETE' || isAttendanceIncomplete(record)) day.incomplete += 1; dailyMap.set(key, day);
  });
  dailyMap.forEach((day, date) => dailySheet.addRow([date, day.total, day.present, day.absent, day.leave, day.late, day.incomplete]));
  dailySheet.getRow(1).font = { bold: true }; dailySheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } }; dailySheet.views = [{ state: 'frozen', ySplit: 1 }]; dailySheet.columns.forEach((col) => { col.width = 18; });
  await AuditLog.create({ actorId: req.user._id, action: 'ATTENDANCE_EXCEL_EXPORTED', entityType: 'ATTENDANCE', details: { reportType: 'CUSTOM', filters: req.query, recordCount: records.length }, ipAddress: req.ip });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.setHeader('Content-Disposition', `attachment; filename="Worker_Attendance_Report_${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await workbook.xlsx.write(res); res.end();
}

module.exports = { checkIn, checkOut, updateLiveLocation, myAttendance, allAttendance, getAttendance, reports, exportExcel };
