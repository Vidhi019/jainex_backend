const test = require('node:test');
const assert = require('node:assert/strict');

const { formatMinutes } = require('../utils/dates');
const User = require('../models/User');

test('formats working minutes as HH:MM', () => {
  assert.equal(formatMinutes(480), '08:00');
  assert.equal(formatMinutes(510), '08:30');
  assert.equal(formatMinutes(540), '09:00');
});

test('marks missing checkout as incomplete', () => {
  assert.equal(formatMinutes(null), 'Incomplete Attendance');
  assert.equal(formatMinutes(undefined), 'Incomplete Attendance');
});

test('employee accounts require a mobile number and PIN but not an employee ID, email, department, or password', async () => {
  const employee = new User({
    name: 'Test Employee',
    mobile: '9876543210',
    role: 'EMPLOYEE',
    pin: '0042',
  });

  await assert.doesNotReject(employee.validate());
  assert.equal(employee.employeeId, undefined);
  assert.equal(employee.email, undefined);
  assert.equal(employee.department, undefined);
});

test('administrator accounts continue to require a password without an employee PIN', async () => {
  const admin = new User({
    name: 'Test Admin',
    employeeId: 'ADM001',
    email: 'admin@example.com',
    department: 'Administration',
    role: 'ADMIN',
    password: 'secure-password',
  });

  await assert.doesNotReject(admin.validate());
});

test('new employees cannot be created without a PIN', async () => {
  const employee = new User({
    name: 'Test Employee',
    mobile: '9876543211',
    role: 'EMPLOYEE',
  });

  await assert.rejects(employee.validate(), /pin/i);
});

test('employee PINs must contain exactly four digits', async () => {
  const employee = new User({
    name: 'Test Employee',
    mobile: '9876543212',
    role: 'EMPLOYEE',
    pin: '42ab',
  });

  await assert.rejects(employee.validate(), /PIN must be exactly 4 digits/i);
});
