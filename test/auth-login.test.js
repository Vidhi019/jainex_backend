const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const { login } = require('../controllers/authController');

test('employee login looks up an active employee by mobile and verifies their PIN', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const employee = {
    _id: 'employee-id',
    name: 'Test Employee',
    role: 'EMPLOYEE',
    mustChangePassword: false,
    pin: 'hashed-pin',
    comparePin: async (candidate) => candidate === '0042',
  };
  let filter;
  let cookie;
  t.mock.method(User, 'find', (query) => {
    filter = query;
    return {
      select(selection) {
        assert.equal(selection, '+pin');
        return {
          limit: async (limit) => {
            assert.equal(limit, 2);
            return [employee];
          },
        };
      },
    };
  });

  const response = {
    cookie(name, value) { cookie = { name, value }; },
    json(body) { this.body = body; },
  };
  await login({ body: { mobile: '9876543210', pin: '0042' } }, response);

  assert.deepEqual(filter, { mobile: '9876543210', role: 'EMPLOYEE', isActive: true });
  assert.equal(response.body.user.role, 'EMPLOYEE');
  assert.equal(response.body.expiresAt, jwt.decode(cookie.value).exp * 1000);
  assert.equal(cookie.name, 'access_token');
  assert.ok(cookie.value);
});
