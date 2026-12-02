const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  employeeId: { type: String, required: function () { return this.role === 'ADMIN'; }, trim: true, uppercase: true },
  email: { type: String, required: function () { return this.role === 'ADMIN'; }, lowercase: true, trim: true },
  mobile: { type: String, trim: true, required: function () { return this.isNew && this.role === 'EMPLOYEE'; } },
  department: { type: String, required: function () { return this.role === 'ADMIN'; }, trim: true },
  designation: { type: String, trim: true },
  joiningDate: { type: Date, required: true, default: Date.now },
  address: { type: String, trim: true },
  profileImageUrl: { type: String, default: '' },
  password: { type: String, required: function () { return this.role === 'ADMIN'; }, select: false },
  pin: {
    type: String,
    required: function () { return this.isNew && this.role === 'EMPLOYEE'; },
    match: [/^\d{4}$/, 'PIN must be exactly 4 digits'],
    select: false,
  },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpiresAt: { type: Date, select: false },
  role: { type: String, enum: ['ADMIN', 'EMPLOYEE'], default: 'EMPLOYEE' },
  isActive: { type: Boolean, default: true },
  deletedAt: { type: Date, default: null },
  mustChangePassword: { type: Boolean, default: false },
}, { timestamps: true });

userSchema.index({ employeeId: 1 }, {
  unique: true,
  partialFilterExpression: { role: 'ADMIN' },
  name: 'admin_employee_id_unique',
});
userSchema.index({ email: 1 }, {
  unique: true,
  partialFilterExpression: { role: 'ADMIN' },
  name: 'admin_email_unique',
});

userSchema.pre('save', async function () {
  if (this.isModified('password') && this.password) this.password = await bcrypt.hash(this.password, 12);
  if (this.isModified('pin') && this.pin) this.pin = await bcrypt.hash(this.pin, 12);
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.comparePin = function (candidate) {
  return bcrypt.compare(candidate, this.pin);
};

module.exports = mongoose.model('User', userSchema);
