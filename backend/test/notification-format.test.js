const test = require('node:test');
const assert = require('node:assert/strict');
const {
  formatEmailDate,
  formatEmailDateTime,
  buildLocationDetails,
  buildAttendanceEmail,
  buildAttendanceSelfieAttachment,
} = require('../utils/notificationFormat');

test('formats email dates in the configured timezone', () => {
  const date = new Date('2026-11-25T09:00:00.000Z');
  assert.match(formatEmailDateTime(date, 'Asia/Kolkata'), /25 November 2026/);
  assert.match(formatEmailDateTime(date, 'Asia/Kolkata'), /02:30 pm IST/i);
  assert.match(formatEmailDate(date, 'Asia/Kolkata'), /25 Nov 2026/);
});

test('falls back to Asia/Kolkata for an invalid timezone', () => {
  assert.equal(
    formatEmailDateTime(new Date('2026-11-25T09:00:00.000Z'), 'not/a-timezone'),
    formatEmailDateTime(new Date('2026-11-25T09:00:00.000Z'), 'Asia/Kolkata')
  );
});

test('includes coordinates, GPS accuracy, and a Google Maps place link', () => {
  const html = buildLocationDetails({ latitude: 19.076, longitude: 72.8777, accuracy: 18.4 });
  assert.match(html, /19\.076000, 72\.877700/);
  assert.match(html, /18 m/);
  assert.match(html, /https:\/\/www\.google\.com\/maps\/search/);
  assert.match(html, /Open employee location in Google Maps/);
  assert.match(html, /background:#087ea8/);
});

test('builds a readable attendance notification email', () => {
  const html = buildAttendanceEmail({
    title: 'Employee Check-in',
    employee: { name: 'Worker Name', employeeId: 'EMP-01' },
    department: 'Operations',
    dateTime: 'Wednesday, 25 November 2026, 02:30 pm IST',
    location: '<p>GPS location</p>',
    selfieUrl: 'https://example.com/selfie.jpg',
    selfieCid: 'attendance-selfie',
  });
  assert.match(html, /Employee Check-in/);
  assert.match(html, /Worker Name \(EMP-01\)/);
  assert.match(html, /02:30 pm IST/);
  assert.match(html, /GPS location/);
  assert.match(html, /src="cid:attendance-selfie"/);
  assert.match(html, /Open full-size attendance selfie/);
});

test('attaches the attendance selfie inline in the email', () => {
  assert.deepEqual(buildAttendanceSelfieAttachment('https://example.com/selfie.jpg'), {
    filename: 'attendance-selfie.jpg',
    path: 'https://example.com/selfie.jpg',
    contentType: 'image/jpeg',
    cid: 'attendance-selfie',
  });
});
