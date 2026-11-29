const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getAbsenceCutoffState,
  getCheckInStatus,
  isAttendanceIncomplete,
  splitAttendanceByCheckInStatus,
} = require('../utils/attendanceStatus');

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
