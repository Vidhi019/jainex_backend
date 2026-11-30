const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const { deleteEmployee } = require('../controllers/employeeController');

test('soft-deletes the employee, revokes access, and records the audit event', async (t) => {
  const employee = { _id: 'employee-id' };
  let query;
  let update;
  let auditEntry;

  t.mock.method(User, 'findOneAndUpdate', (filter, changes, options) => {
    query = { filter, options };
    update = changes;
    return { select: async (fields) => {
      assert.equal(fields, '-password -pin');
      return employee;
    } };
  });
  t.mock.method(AuditLog, 'create', async (entry) => {
    auditEntry = entry;
  });

  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await deleteEmployee({
    params: { id: 'employee-id' },
    user: { _id: 'admin-id' },
    ip: '127.0.0.1',
  }, response);

  assert.deepEqual(query.filter, { _id: 'employee-id', role: 'EMPLOYEE', deletedAt: null });
  assert.equal(query.options.new, true);
  assert.equal(update.isActive, false);
  assert.ok(update.deletedAt instanceof Date);
  assert.equal(auditEntry.action, 'EMPLOYEE_DELETED');
  assert.equal(auditEntry.actorId, 'admin-id');
  assert.equal(response.body.message, 'Employee deleted successfully');
});
