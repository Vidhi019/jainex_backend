const test = require('node:test');
const assert = require('node:assert/strict');

const { setAuthCookie } = require('../utils/auth');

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
});
