const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateWorkingMinutes,
  calculateOvertime,
  getAbsenceCutoffState,
  getCheckInStatus,
  isAttendanceIncomplete,
  splitAttendanceByCheckInStatus,
} = require('../utils/attendanceStatus');

test('marks shifts longer than 13 hours as overtime', () => {
  assert.deepEqual(calculateOvertime(780), { isOvertime: false, overtimeMinutes: 0 });
  assert.deepEqual(calculateOvertime(781), { isOvertime: true, overtimeMinutes: 1 });
  assert.deepEqual(calculateOvertime(14 * 60), { isOvertime: true, overtimeMinutes: 60 });
});

test('sums completed same-day and overnight work sessions', () => {
  const attendance = {
    sessions: [
      {
        checkIn: { time: new Date('2026-12-05T03:30:00Z') },
        checkOut: { time: new Date('2026-12-06T02:30:00Z') },
      },
      {
        checkIn: { time: new Date('2026-12-06T04:30:00Z') },
        checkOut: { time: new Date('2026-12-06T06:30:00Z') },
      },
    ],
  };

  assert.equal(calculateWorkingMinutes(attendance), 1500);
});

test('marks check-ins at or before the threshold as present', () => {
  assert.equal(getCheckInStatus(new Date('2026-11-25T03:45:00Z'), '09:15', 'Asia/Kolkata'), 'PRESENT');
});

test('marks check-ins after the configured local threshold as late', () => {
  assert.equal(getCheckInStatus(new Date('2026-11-25T03:46:00Z'), '09:15', 'Asia/Kolkata'), 'LATE');
});

test('missing attendance check-out is incomplete without changing present/late status', () => {
  assert.equal(isAttendanceIncomplete({ status: 'LATE', checkIn: { time: new Date() } }), true);
  assert.equal(isAttendanceIncomplete({ status: 'PRESENT', checkIn: { time: new Date() }, checkOut: { time: new Date() } }), false);
  assert.notEqual(getCheckInStatus(new Date('2026-11-25T03:46:00Z'), '09:15', 'Asia/Kolkata'), 'ABSENT');
});

test('only counts no-check-in employees absent after office close on working days', () => {
  const settings = { timeZone: 'Asia/Kolkata', officeEndTime: '18:00' };
  assert.equal(getAbsenceCutoffState({
    ...settings,
    timestamp: new Date('2026-11-25T12:29:00Z'),
  }).cutoffReached, false);
  assert.equal(getAbsenceCutoffState({
    ...settings,
    timestamp: new Date('2026-11-25T12:30:00Z'),
  }).cutoffReached, true);
  assert.equal(getAbsenceCutoffState({
    ...settings,
    timestamp: new Date('2026-11-29T13:00:00Z'),
  }).cutoffReached, false);
});

test('splits checked-in employees into on-time and late lists', () => {
  const records = [
    { status: 'PRESENT', checkIn: { time: new Date() } },
    { status: 'LATE', isLate: true, checkIn: { time: new Date() } },
    { status: 'INCOMPLETE', isLate: false, checkIn: { time: new Date() } },
    { status: 'ABSENT' },
  ];
  const groups = splitAttendanceByCheckInStatus(records);
  assert.equal(groups.present.length, 2);
  assert.equal(groups.late.length, 1);
});
