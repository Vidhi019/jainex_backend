const mongoose = require('mongoose');

const notificationLogSchema = new mongoose.Schema({
  type: { type: String, enum: ['CHECK_IN', 'CHECK_OUT', 'GEOFENCE_EXIT', 'LEAVE_APPLIED', 'LEAVE_STATUS', 'PASSWORD_RESET'], required: true },
  recipient: { type: String, required: true },
  subject: { type: String, required: true },
  status: { type: String, enum: ['PENDING', 'SENT', 'FAILED'], default: 'PENDING' },
  attempts: { type: Number, default: 0 },
  payload: mongoose.Schema.Types.Mixed,
  error: String,
  sentAt: Date,
}, { timestamps: true });

notificationLogSchema.index({ status: 1, createdAt: 1 });

module.exports = mongoose.model('NotificationLog', notificationLogSchema);
