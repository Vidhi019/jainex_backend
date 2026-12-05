const mongoose = require('mongoose');

const locationSchema = new mongoose.Schema({
  time: Date,
  selfieUrl: { type: String, required: true },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  accuracy: { type: Number, required: true, min: 0 },
}, { _id: false });

const trackedLocationSchema = new mongoose.Schema({
  time: { type: Date, required: true },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  accuracy: { type: Number, required: true, min: 0 },
}, { _id: false });

const attendanceSchema = new mongoose.Schema({
  workerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  attendanceDate: { type: Date, required: true, index: true },
  checkIn: locationSchema,
  checkOut: locationSchema,
  sessions: [{
    checkIn: locationSchema,
    checkOut: locationSchema,
  }],
  lastLocation: trackedLocationSchema,
  outsideGeofence: { type: Boolean, default: null },
  outsideGeofenceSince: Date,
  geofenceExitNotifiedAt: Date,
  totalWorkingMinutes: { type: Number, min: 0, default: null },
  overtimeMinutes: { type: Number, min: 0, default: 0 },
  isOvertime: { type: Boolean, default: false },
  status: { type: String, enum: ['PRESENT', 'LATE', 'ABSENT', 'INCOMPLETE', 'ON_LEAVE'], default: 'INCOMPLETE' },
  isLate: { type: Boolean, default: false },
  remarks: { type: String, trim: true },
}, { timestamps: true });

attendanceSchema.index({ workerId: 1, attendanceDate: 1 }, { unique: true });
attendanceSchema.index({ attendanceDate: 1, status: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
