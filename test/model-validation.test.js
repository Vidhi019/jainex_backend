const test = require('node:test');
const assert = require('node:assert/strict');

const { formatMinutes } = require('../utils/dates');

test('formats working minutes as HH:MM', () => {
  assert.equal(formatMinutes(480), '08:00');
  assert.equal(formatMinutes(510), '08:30');
  assert.equal(formatMinutes(540), '09:00');
});

test('marks missing checkout as incomplete', () => {
  assert.equal(formatMinutes(null), 'Incomplete Attendance');
  assert.equal(formatMinutes(undefined), 'Incomplete Attendance');
});
