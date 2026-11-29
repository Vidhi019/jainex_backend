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
  officeEndTime = '18:00',
  workingDays = [1, 2, 3, 4, 5],
  weeklyHolidays = [0],
}) {
  const { weekday, minutes } = getLocalParts(timestamp, timeZone);
  const isWorkingDay = workingDays.includes(weekday) && !weeklyHolidays.includes(weekday);
  const [endHour, endMinute] = officeEndTime.split(':').map(Number);
  const validEndTime = Number.isInteger(endHour) && endHour >= 0 && endHour <= 23
    && Number.isInteger(endMinute) && endMinute >= 0 && endMinute <= 59;

  return {
    isWorkingDay,
    cutoffReached: isWorkingDay && validEndTime && minutes >= endHour * 60 + endMinute,
  };
}

module.exports = {
  getCheckInStatus,
  isAttendanceIncomplete,
  splitAttendanceByCheckInStatus,
  getAbsenceCutoffState,
};
