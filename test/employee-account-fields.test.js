const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { createEmployee } = require('../controllers/employeeController');

test('employee creation ignores employee ID, email, and department fields', async (t) => {
  let createdAccount;
  t.mock.method(User, 'findOne', () => ({ select: async () => null }));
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
  assert.match(response.body.temporaryPin, /^\d{4}$/);
});
