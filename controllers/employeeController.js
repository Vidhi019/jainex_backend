const crypto = require('crypto');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

function temporaryPassword() { return `Jainex-${crypto.randomBytes(8).toString('base64url')}!`; }
function temporaryPin() { return String(crypto.randomInt(0, 10000)).padStart(4, '0'); }

async function createAccount(req, res, role) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: errors.array() });
  if (role === 'EMPLOYEE') {
    const existingEmployee = await User.findOne({
      mobile: req.body.mobile.trim(),
      role: 'EMPLOYEE',
      isActive: true,
    }).select('_id');
    if (existingEmployee) return res.status(409).json({ message: 'An employee account with this mobile number already exists' });
  }

  const credential = role === 'EMPLOYEE' ? req.body.pin : temporaryPassword();
  const accountData = role === 'EMPLOYEE'
    ? Object.fromEntries(['name', 'mobile', 'designation', 'joiningDate', 'address', 'profileImageUrl']
      .filter((key) => req.body[key] !== undefined)
      .map((key) => [key, req.body[key]]))
    : req.body;
  const user = await User.create({
    ...accountData,
    ...(role === 'ADMIN' ? { department: req.body.department || 'Administration' } : {}),
    ...(role === 'EMPLOYEE' ? { pin: credential } : { password: credential }),
    role,
    mustChangePassword: role === 'ADMIN',
    isActive: true,
  });
  await AuditLog.create({ actorId: req.user._id, action: `${role}_CREATED`, entityType: 'USER', entityId: user._id, ipAddress: req.ip });
  const userData = user.toObject();
  delete userData.password;
  delete userData.pin;
  res.status(201).json({
    user: userData,
    ...(role === 'EMPLOYEE' ? { temporaryPin: credential } : { temporaryPassword: credential }),
  });
}

async function createEmployee(req, res) { return createAccount(req, res, 'EMPLOYEE'); }
async function createAdmin(req, res) { return createAccount(req, res, 'ADMIN'); }

async function listEmployees(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const filter = { role: 'EMPLOYEE', deletedAt: null };
  if (req.query.status) filter.isActive = req.query.status === 'active';
  if (req.query.search) {
    const search = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [{ name: new RegExp(search, 'i') }, { mobile: new RegExp(search, 'i') }];
  }
  const [employees, total] = await Promise.all([User.find(filter).select('-password -pin').sort({ name: 1 }).skip((page - 1) * limit).limit(limit), User.countDocuments(filter)]);
  res.json({ employees, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

async function getEmployee(req, res) {
  const employee = await User.findOne({ _id: req.params.id, role: 'EMPLOYEE', deletedAt: null }).select('-password -pin');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });
  res.json({ employee });
}

async function updateEmployee(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: errors.array() });
  const allowed = ['name', 'mobile', 'designation', 'joiningDate', 'address', 'profileImageUrl', 'isActive'];
  const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  if (typeof updates.mobile === 'string') {
    updates.mobile = updates.mobile.trim();
    if (!updates.mobile) delete updates.mobile;
    else {
      const existingEmployee = await User.findOne({
        _id: { $ne: req.params.id },
        mobile: updates.mobile,
        role: 'EMPLOYEE',
        isActive: true,
      }).select('_id');
      if (existingEmployee) return res.status(409).json({ message: 'An employee account with this mobile number already exists' });
    }
  }
  const employee = await User.findOneAndUpdate({ _id: req.params.id, role: 'EMPLOYEE', deletedAt: null }, updates, { new: true, runValidators: true }).select('-password -pin');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });
  await AuditLog.create({ actorId: req.user._id, action: 'EMPLOYEE_UPDATED', entityType: 'USER', entityId: employee._id, details: updates, ipAddress: req.ip });
  res.json({ employee });
}

async function setStatus(req, res) {
  const employee = await User.findOneAndUpdate({ _id: req.params.id, role: 'EMPLOYEE', deletedAt: null }, { isActive: req.body.isActive }, { new: true, runValidators: true }).select('-password -pin');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });
  await AuditLog.create({ actorId: req.user._id, action: req.body.isActive ? 'EMPLOYEE_ACTIVATED' : 'EMPLOYEE_DEACTIVATED', entityType: 'USER', entityId: employee._id, ipAddress: req.ip });
  res.json({ employee });
}

async function resetPin(req, res) {
  const pin = temporaryPin();
  const employee = await User.findOne({ _id: req.params.id, role: 'EMPLOYEE', deletedAt: null }).select('+pin');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });
  employee.pin = pin;
  await employee.save();
  await AuditLog.create({ actorId: req.user._id, action: 'EMPLOYEE_PIN_RESET', entityType: 'USER', entityId: employee._id, ipAddress: req.ip });
  res.json({ temporaryPin: pin });
}

async function deleteEmployee(req, res) {
  const employee = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'EMPLOYEE', deletedAt: null },
    { isActive: false, deletedAt: new Date() },
    { new: true, runValidators: true },
  ).select('-password -pin');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });

  await AuditLog.create({
    actorId: req.user._id,
    action: 'EMPLOYEE_DELETED',
    entityType: 'USER',
    entityId: employee._id,
    ipAddress: req.ip,
  });
  res.json({ message: 'Employee deleted successfully' });
}

module.exports = { createEmployee, createAdmin, listEmployees, getEmployee, updateEmployee, setStatus, resetPin, deleteEmployee };
