const test = require('node:test');
const assert = require('node:assert/strict');

const jwt = require('jsonwebtoken');
const { signToken, setAuthCookie } = require('../utils/auth');

test('auth tokens expire after 12 hours', (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const token = signToken({ _id: 'admin-id', role: 'ADMIN' });
  const payload = jwt.decode(token);

  assert.equal(payload.exp - payload.iat, 12 * 60 * 60);
});

test('production auth cookies are secure and use same-site protection', (t) => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousCookieSecure = process.env.COOKIE_SECURE;
  const previousCookieSameSite = process.env.COOKIE_SAMESITE;
  process.env.NODE_ENV = 'production';
  delete process.env.COOKIE_SECURE;
  delete process.env.COOKIE_SAMESITE;
  t.after(() => {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousCookieSecure === undefined) delete process.env.COOKIE_SECURE;
    else process.env.COOKIE_SECURE = previousCookieSecure;
    if (previousCookieSameSite === undefined) delete process.env.COOKIE_SAMESITE;
    else process.env.COOKIE_SAMESITE = previousCookieSameSite;
  });

  let cookieOptions;
  setAuthCookie({ cookie: (_name, _token, options) => { cookieOptions = options; } }, 'test-token');

  assert.equal(cookieOptions.secure, true);
  assert.equal(cookieOptions.sameSite, 'lax');
  assert.equal(cookieOptions.httpOnly, true);
  assert.equal(cookieOptions.maxAge, 12 * 60 * 60 * 1000);
});
