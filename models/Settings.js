const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema({
  organizationName: { type: String, default: 'Jainex Wire & Cable' },
  officeStartTime: { type: String, default: '09:00' },
  officeEndTime: { type: String, default: '18:00' },
  lateAfter: { type: String, default: '09:15' },
  halfDayThresholdMinutes: { type: Number, default: 240 },
  minimumWorkingMinutes: { type: Number, default: 480 },
  workingDays: [{ type: Number, min: 0, max: 6 }],
  weeklyHolidays: [{ type: Number, min: 0, max: 6 }],
  timezone: { type: String, default: 'Asia/Kolkata' },
  gpsAccuracyLimit: { type: Number, default: 100 },
  geofenceEnabled: { type: Boolean, default: false },
  officeLatitude: Number,
  officeLongitude: Number,
  attendanceRadiusMeters: { type: Number, default: 200 },
  overnightShiftEnabled: { type: Boolean, default: true },
  adminEmail: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('Settings', settingsSchema);
