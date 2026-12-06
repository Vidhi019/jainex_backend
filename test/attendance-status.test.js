const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateWorkingMinutes,
  calculateOvertime,
  calculateAttendanceOvertime,
  getAbsenceCutoffState,
  getCheckInStatus,
  isAttendanceIncomplete,
  splitAttendanceByCheckInStatus,
} = require('../utils/attendanceStatus');

test('calculates overtime only beyond 12 hours in each shift', () => {
  assert.deepEqual(calculateOvertime(12 * 60), { isOvertime: false, overtimeMinutes: 0 });
  assert.deepEqual(calculateOvertime(14 * 60), { isOvertime: true, overtimeMinutes: 120 });
  assert.deepEqual(calculateAttendanceOvertime({
    sessions: [
      { checkIn: { time: new Date('2026-12-05T00:00:00Z') }, checkOut: { time: new Date('2026-12-05T06:00:00Z') } },
      { checkIn: { time: new Date('2026-12-05T08:00:00Z') }, checkOut: { time: new Date('2026-12-05T14:00:00Z') } },
    ],
  }), { isOvertime: false, overtimeMinutes: 0 });
  assert.deepEqual(calculateAttendanceOvertime({
    sessions: [
      { checkIn: { time: new Date('2026-12-05T00:00:00Z') }, checkOut: { time: new Date('2026-12-05T14:00:00Z') } },
    ],
  }), { isOvertime: true, overtimeMinutes: 120 });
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

test('calculates an overnight shift from its check-in to its check-out', () => {
  const attendance = {
    sessions: [{
      checkIn: { time: new Date('2026-12-05T18:00:00Z') },
      checkOut: { time: new Date('2026-12-06T08:00:00Z') },
    }],
  };

  assert.equal(calculateWorkingMinutes(attendance), 14 * 60);
  assert.deepEqual(calculateAttendanceOvertime(attendance), {
    isOvertime: true,
    overtimeMinutes: 2 * 60,
  });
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

test('marks no-check-in employees absent after 1 PM on working days', () => {
  const settings = { timeZone: 'Asia/Kolkata', absenceCutoffTime: '13:00' };
  assert.equal(getAbsenceCutoffState({
    ...settings,
    timestamp: new Date('2026-11-25T07:29:00Z'),
  }).cutoffReached, false);
  assert.equal(getAbsenceCutoffState({
    ...settings,
    timestamp: new Date('2026-11-25T07:30:00Z'),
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
