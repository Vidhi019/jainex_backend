const ExcelJS = require('exceljs');
const Attendance = require('../models/Attendance');
const Settings = require('../models/Settings');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { uploadDataUri } = require('../config/cloudinary');
const { sendNotification } = require('../services/notificationService');
const { startOfDay, formatMinutes } = require('../utils/dates');
const { getCheckInStatus, isAttendanceIncomplete } = require('../utils/attendanceStatus');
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

function validLocation(body) {
  const latitude = Number(body.latitude), longitude = Number(body.longitude), accuracy = Number(body.accuracy);
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 && Number.isFinite(accuracy) && accuracy >= 0;
}

async function geofenceCheck(body) {
  const settings = await Settings.findOne();
  if (!settings?.geofenceEnabled) return;
  if (!settings.officeLatitude || !settings.officeLongitude) throw Object.assign(new Error('Office geofence is not configured'), { status: 400 });
  const R = 6371000;
  const toRad = (v) => v * Math.PI / 180;
  const dLat = toRad(Number(body.latitude) - settings.officeLatitude);
  const dLon = toRad(Number(body.longitude) - settings.officeLongitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(settings.officeLatitude)) * Math.cos(toRad(Number(body.latitude))) * Math.sin(dLon / 2) ** 2;
  const distance = 2 * R * Math.asin(Math.sqrt(a));
  if (distance > settings.attendanceRadiusMeters) throw Object.assign(new Error('You are outside the configured office geofence'), { status: 400 });
}

async function checkIn(req, res) {
  try {
    if (!req.body.selfie || !req.body.selfie.startsWith('data:image/')) return res.status(400).json({ message: 'A live camera selfie is required' });
    if (!validLocation(req.body)) return res.status(400).json({ message: 'Valid GPS coordinates and accuracy are required' });
    await geofenceCheck(req.body);
    const today = startOfDay();
    if (await Attendance.findOne({ workerId: req.user._id, attendanceDate: today })) return res.status(409).json({ message: 'Check-in already recorded for today' });

    const selfieUrl = await uploadDataUri(req.body.selfie);
    const now = new Date();
    const settings = await Settings.findOne();
    const status = getCheckInStatus(now, settings?.lateAfter, settings?.timezone);
    const isLate = status === 'LATE';
    const attendance = await Attendance.create({ workerId: req.user._id, attendanceDate: today, checkIn: { time: now, selfieUrl, latitude: Number(req.body.latitude), longitude: Number(req.body.longitude), accuracy: Number(req.body.accuracy) }, status, isLate });

    const timeZone = settings?.timezone || 'Asia/Kolkata';
    const dateTime = formatEmailDateTime(now, timeZone);
    const location = buildLocationDetails(req.body);
    const html = buildAttendanceEmail({
      title: 'Employee Check-in',
      employee: { name: escapeHtml(req.user.name), employeeId: escapeHtml(req.user.employeeId) },
      department: escapeHtml(req.user.department || ''),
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
    await geofenceCheck(req.body);
    const today = startOfDay();
    const attendance = await Attendance.findOne({ workerId: req.user._id, attendanceDate: today });
    if (!attendance?.checkIn?.time) return res.status(400).json({ message: 'Check-in is required before check-out' });
    if (attendance.checkOut?.time) return res.status(409).json({ message: 'Check-out already recorded for today' });

    const selfieUrl = await uploadDataUri(req.body.selfie);
    const now = new Date();
    const settings = await Settings.findOne();
    let elapsed = now - attendance.checkIn.time;
    if (elapsed < 0 && settings?.overnightShiftEnabled) elapsed += 24 * 60 * 60 * 1000;
    if (elapsed < 0) return res.status(400).json({ message: 'Invalid overnight attendance duration' });
    const minutes = Math.max(0, Math.round(elapsed / 60000));
    attendance.checkOut = { time: now, selfieUrl, latitude: Number(req.body.latitude), longitude: Number(req.body.longitude), accuracy: Number(req.body.accuracy) };
    attendance.totalWorkingMinutes = minutes;
    attendance.status = attendance.isLate ? 'LATE' : 'PRESENT';
    await attendance.save();

    const timeZone = settings?.timezone || 'Asia/Kolkata';
    const dateTime = formatEmailDateTime(now, timeZone);
    const location = buildLocationDetails(req.body);
    const html = buildAttendanceEmail({
      title: 'Employee Check-out',
      employee: { name: escapeHtml(req.user.name), employeeId: escapeHtml(req.user.employeeId) },
      department: escapeHtml(req.user.department || ''),
      dateTime: `${escapeHtml(dateTime)}<br><strong>Check-in:</strong> ${escapeHtml(formatEmailDateTime(attendance.checkIn.time, timeZone))}`,
      location,
      selfieUrl,
      total: formatMinutes(minutes),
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
  res.json({ records, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

async function allAttendance(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1); const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100); const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.employeeId) { const employee = await User.findOne({ employeeId: req.query.employeeId }); if (employee) filter.workerId = employee._id; else return res.json({ records: [], pagination: { page, limit, total: 0, pages: 0 } }); }
  if (req.query.startDate || req.query.endDate) filter.attendanceDate = { ...(req.query.startDate ? { $gte: new Date(req.query.startDate) } : {}), ...(req.query.endDate ? { $lte: new Date(req.query.endDate) } : {}) };
  const [records, total] = await Promise.all([Attendance.find(filter).populate('workerId', 'name employeeId department designation').sort({ attendanceDate: -1 }).skip((page - 1) * limit).limit(limit), Attendance.countDocuments(filter)]);
  res.json({ records, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

async function getAttendance(req, res) {
  const attendance = await Attendance.findById(req.params.id).populate('workerId', 'name employeeId department designation');
  if (!attendance) return res.status(404).json({ message: 'Attendance record not found' });
  if (req.user.role !== 'ADMIN' && String(attendance.workerId._id) !== String(req.user._id)) return res.status(403).json({ message: 'Forbidden' });
  res.json({ attendance });
}

async function reports(req, res) { const records = await Attendance.find().populate('workerId', 'name employeeId department'); res.json({ records }); }

async function exportExcel(req, res) {
  const filter = {}; if (req.query.startDate) filter.attendanceDate = { $gte: new Date(req.query.startDate) }; if (req.query.endDate) filter.attendanceDate = { ...filter.attendanceDate, $lte: new Date(req.query.endDate) }; if (req.query.status) filter.status = req.query.status;
  if (req.query.employeeId) { const employee = await User.findOne({ employeeId: req.query.employeeId }); if (employee) filter.workerId = employee._id; }
  if (req.query.department) { const workers = await User.find({ department: req.query.department }).select('_id'); filter.workerId = { $in: workers.map((u) => u._id) }; }
  const records = await Attendance.find(filter).populate('workerId', 'name employeeId department designation');
  const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet('DAILY ATTENDANCE');
  sheet.columns = [{ header: 'Sr. No.' }, { header: 'Employee ID.' }, { header: 'Employee Name' }, { header: 'Department' }, { header: 'Designation' }, { header: 'Date' }, { header: 'Check-in Time' }, { header: 'Check-out Time' }, { header: 'Total Working Hours' }, { header: 'Attendance Status' }];
  records.forEach((record, i) => {
    const status = isAttendanceIncomplete(record) ? `${record.status} (INCOMPLETE)` : record.status;
    sheet.addRow([i + 1, record.workerId?.employeeId, record.workerId?.name, record.workerId?.department, record.workerId?.designation, record.attendanceDate, record.checkIn?.time, record.checkOut?.time, formatMinutes(record.totalWorkingMinutes), status]);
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
  summarySheet.columns = [{ header: 'Employee ID' }, { header: 'Employee Name' }, { header: 'Department' }, { header: 'Total Working Days' }, { header: 'Present Days' }, { header: 'Absent Days' }, { header: 'Leave Days' }, { header: 'Late Days' }, { header: 'Incomplete Days' }, { header: 'Total Working Hours' }, { header: 'Average Working Hours' }];
  employeeMap.forEach((item) => summarySheet.addRow([item.employee?.employeeId, item.employee?.name, item.employee?.department, item.workingDays, item.present, item.absent, item.leave, item.late, item.incomplete, formatMinutes(item.minutes), formatMinutes(item.present ? Math.round(item.minutes / item.present) : 0)]));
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

module.exports = { checkIn, checkOut, myAttendance, allAttendance, getAttendance, reports, exportExcel };
