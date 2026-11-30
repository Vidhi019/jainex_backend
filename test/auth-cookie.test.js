const test = require('node:test');
const assert = require('node:assert/strict');

const { setAuthCookie } = require('../utils/auth');

test('production auth cookies support cross-site frontend requests securely', (t) => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousCookieSecure = process.env.COOKIE_SECURE;
  process.env.NODE_ENV = 'production';
  delete process.env.COOKIE_SECURE;
  t.after(() => {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousCookieSecure === undefined) delete process.env.COOKIE_SECURE;
    else process.env.COOKIE_SECURE = previousCookieSecure;
  });

  let cookieOptions;
  setAuthCookie({ cookie: (_name, _token, options) => { cookieOptions = options; } }, 'test-token');

  assert.equal(cookieOptions.secure, true);
  assert.equal(cookieOptions.sameSite, 'none');
  assert.equal(cookieOptions.httpOnly, true);
});
