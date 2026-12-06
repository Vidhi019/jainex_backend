function getCheckInStatus(timestamp, lateAfter, timeZone = 'Asia/Kolkata') {
  if (!lateAfter) return 'PRESENT';

  const [thresholdHour, thresholdMinute] = lateAfter.split(':').map(Number);
  if (
    !Number.isInteger(thresholdHour) || thresholdHour < 0 || thresholdHour > 23
    || !Number.isInteger(thresholdMinute) || thresholdMinute < 0 || thresholdMinute > 59
  ) {
    throw new Error('Configured late threshold must use HH:mm format');
  }

  let localTimeZone = timeZone;
  try {
    new Intl.DateTimeFormat('en', { timeZone: localTimeZone }).format(timestamp);
  } catch {
    localTimeZone = 'Asia/Kolkata';
  }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: localTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(timestamp);
  const part = (type) => Number(parts.find((item) => item.type === type).value);
  const checkInMinutes = part('hour') * 60 + part('minute');
  const lateAfterMinutes = thresholdHour * 60 + thresholdMinute;

  return checkInMinutes > lateAfterMinutes ? 'LATE' : 'PRESENT';
}

function isAttendanceIncomplete(attendance) {
  return Boolean(attendance.checkIn?.time && !attendance.checkOut?.time);
}

function calculateWorkingMinutes(attendance) {
  if (!attendance) return null;

  if (attendance.sessions?.length) {
    const milliseconds = attendance.sessions.reduce((total, session) => {
      if (!session.checkIn?.time || !session.checkOut?.time) return total;
      const elapsed = new Date(session.checkOut.time).getTime() - new Date(session.checkIn.time).getTime();
      return total + (elapsed > 0 ? elapsed : 0);
    }, 0);
    return Math.max(0, Math.round(milliseconds / 60000));
  }

  if (!attendance.checkIn?.time || !attendance.checkOut?.time) return null;
  const elapsed = new Date(attendance.checkOut.time).getTime() - new Date(attendance.checkIn.time).getTime();
  return elapsed > 0 ? Math.max(0, Math.round(elapsed / 60000)) : null;
}

function calculateOvertime(totalWorkingMinutes, thresholdMinutes = 12 * 60) {
  if (totalWorkingMinutes == null) return { isOvertime: false, overtimeMinutes: 0 };
  if (!Number.isFinite(thresholdMinutes) || thresholdMinutes < 0) thresholdMinutes = 12 * 60;
  const overtimeMinutes = Math.max(0, totalWorkingMinutes - thresholdMinutes);
  return { isOvertime: overtimeMinutes > 0, overtimeMinutes };
}

function calculateAttendanceOvertime(attendance) {
  if (!attendance) return { isOvertime: false, overtimeMinutes: 0 };
  const shifts = attendance.sessions?.length
    ? attendance.sessions
    : [{ checkIn: attendance.checkIn, checkOut: attendance.checkOut }];
  const overtimeMinutes = shifts.reduce((total, shift) => {
    if (!shift.checkIn?.time || !shift.checkOut?.time) return total;
    const elapsed = new Date(shift.checkOut.time).getTime() - new Date(shift.checkIn.time).getTime();
    if (elapsed <= 0) return total;
    const shiftMinutes = Math.round(elapsed / 60000);
    return total + calculateOvertime(shiftMinutes).overtimeMinutes;
  }, 0);

  return { isOvertime: overtimeMinutes > 0, overtimeMinutes };
}

function splitAttendanceByCheckInStatus(records) {
  return records.reduce((groups, record) => {
    if (!record.checkIn?.time) return groups;
    if (record.status === 'LATE' || record.isLate) groups.late.push(record);
    else if (record.status !== 'ABSENT' && record.status !== 'ON_LEAVE') groups.present.push(record);
    return groups;
  }, { present: [], late: [] });
}

function getLocalParts(timestamp, timeZone) {
  let localTimeZone = timeZone;
  try {
    new Intl.DateTimeFormat('en', { timeZone: localTimeZone }).format(timestamp);
  } catch {
    localTimeZone = 'Asia/Kolkata';
  }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: localTimeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(timestamp);
  const part = (type) => parts.find((item) => item.type === type).value;
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  return {
    weekday: weekdays[part('weekday')],
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  };
}

function getAbsenceCutoffState({
  timestamp = new Date(),
  timeZone = 'Asia/Kolkata',
  absenceCutoffTime = '13:00',
  workingDays = [1, 2, 3, 4, 5],
  weeklyHolidays = [0],
}) {
  const { weekday, minutes } = getLocalParts(timestamp, timeZone);
  const isWorkingDay = workingDays.includes(weekday) && !weeklyHolidays.includes(weekday);
  const [cutoffHour, cutoffMinute] = absenceCutoffTime.split(':').map(Number);
  const validCutoffTime = Number.isInteger(cutoffHour) && cutoffHour >= 0 && cutoffHour <= 23
    && Number.isInteger(cutoffMinute) && cutoffMinute >= 0 && cutoffMinute <= 59;

  return {
    isWorkingDay,
    cutoffReached: isWorkingDay && validCutoffTime && minutes >= cutoffHour * 60 + cutoffMinute,
  };
}

module.exports = {
  getCheckInStatus,
  isAttendanceIncomplete,
  calculateWorkingMinutes,
  calculateOvertime,
  calculateAttendanceOvertime,
  splitAttendanceByCheckInStatus,
  getAbsenceCutoffState,
};
