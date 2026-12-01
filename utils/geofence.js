function distanceMeters(latitude1, longitude1, latitude2, longitude2) {
  const earthRadiusMeters = 6371000;
  const toRadians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(latitude2 - latitude1);
  const longitudeDelta = toRadians(longitude2 - longitude1);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(latitude1))
    * Math.cos(toRadians(latitude2))
    * Math.sin(longitudeDelta / 2) ** 2;

  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(haversine));
}

function isOutsideGeofence(location, settings) {
  const distance = distanceMeters(
    settings.officeLatitude,
    settings.officeLongitude,
    location.latitude,
    location.longitude,
  );
  return distance > settings.attendanceRadiusMeters + location.accuracy;
}

module.exports = { distanceMeters, isOutsideGeofence };
