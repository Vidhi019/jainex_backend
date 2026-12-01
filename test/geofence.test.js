const test = require('node:test');
const assert = require('node:assert/strict');

const { distanceMeters, isOutsideGeofence } = require('../utils/geofence');

test('geofence distance is zero at the configured office coordinates', () => {
  assert.equal(distanceMeters(19.076, 72.8777, 19.076, 72.8777), 0);
});

test('location accuracy is included before classifying a worker outside the radius', () => {
  const settings = {
    officeLatitude: 19.076,
    officeLongitude: 72.8777,
    attendanceRadiusMeters: 200,
  };
  const location = {
    latitude: 19.076,
    longitude: 72.8801,
    accuracy: 100,
  };

  assert.equal(isOutsideGeofence(location, settings), false);
  assert.equal(isOutsideGeofence({ ...location, longitude: 72.881 }, settings), true);
});
