const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { createEmployee, updateEmployee } = require('../controllers/employeeController');

test('employee creation uses the admin-entered PIN and ignores employee ID, email, and department fields', async (t) => {
  let createdAccount;
  let duplicateFilter;
  t.mock.method(User, 'findOne', (filter) => {
    duplicateFilter = filter;
    return { select: async () => null };
  });
  t.mock.method(User, 'create', async (account) => {
    createdAccount = account;
    return { _id: 'employee-id', toObject: () => ({ ...account, _id: 'employee-id' }) };
  });
  t.mock.method(AuditLog, 'create', async () => {});

  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await createEmployee({
    body: {
      name: 'Test Employee',
      mobile: '9876543210',
      pin: '0042',
      employeeId: 'SHOULD-NOT-SAVE',
      email: 'should-not-save@example.com',
      department: 'Should Not Save',
    },
    user: { _id: 'admin-id' },
    ip: '127.0.0.1',
  }, response);

  assert.equal(createdAccount.employeeId, undefined);
  assert.equal(createdAccount.email, undefined);
  assert.equal(createdAccount.department, undefined);
  assert.equal(createdAccount.pin, '0042');
  assert.equal(response.body.temporaryPin, '0042');
  assert.deepEqual(duplicateFilter, {
    mobile: '9876543210',
    role: 'EMPLOYEE',
    isActive: true,
  });
});

test('updating an employee mobile checks duplicates among active employees only', async (t) => {
  let duplicateFilter;
  t.mock.method(User, 'findOne', (filter) => {
    duplicateFilter = filter;
    return { select: async () => null };
  });
  t.mock.method(User, 'findOneAndUpdate', () => ({
    select: async () => ({ _id: 'employee-id', mobile: '9876543211' }),
  }));
  t.mock.method(AuditLog, 'create', async () => {});

  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await updateEmployee({
    params: { id: 'employee-id' },
    body: { mobile: '9876543211' },
    user: { _id: 'admin-id' },
    ip: '127.0.0.1',
  }, response);

  assert.deepEqual(duplicateFilter, {
    _id: { $ne: 'employee-id' },
    mobile: '9876543211',
    role: 'EMPLOYEE',
    isActive: true,
  });
  assert.equal(response.body.employee.mobile, '9876543211');
});
