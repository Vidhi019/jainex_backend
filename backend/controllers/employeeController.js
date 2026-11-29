const crypto = require('crypto');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

function temporaryPassword() { return `Jainex-${crypto.randomBytes(8).toString('base64url')}!`; }

async function createAccount(req, res, role) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: errors.array() });
  const password = temporaryPassword();
  const user = await User.create({
    ...req.body,
    department: req.body.department || (role === 'ADMIN' ? 'Administration' : undefined),
    password,
    role,
    mustChangePassword: true,
    isActive: true,
  });
  await AuditLog.create({ actorId: req.user._id, action: `${role}_CREATED`, entityType: 'USER', entityId: user._id, ipAddress: req.ip });
  res.status(201).json({ user: { ...user.toObject(), password: undefined }, temporaryPassword: password });
}

async function createEmployee(req, res) { return createAccount(req, res, 'EMPLOYEE'); }
async function createAdmin(req, res) { return createAccount(req, res, 'ADMIN'); }

async function listEmployees(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const filter = { role: 'EMPLOYEE' };
  if (req.query.department) filter.department = req.query.department;
  if (req.query.status) filter.isActive = req.query.status === 'active';
  if (req.query.search) filter.$or = [{ name: new RegExp(req.query.search, 'i') }, { employeeId: new RegExp(req.query.search, 'i') }, { email: new RegExp(req.query.search, 'i') }];
  const [employees, total] = await Promise.all([User.find(filter).select('-password').sort({ name: 1 }).skip((page - 1) * limit).limit(limit), User.countDocuments(filter)]);
  res.json({ employees, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

async function getEmployee(req, res) {
  const employee = await User.findOne({ _id: req.params.id, role: 'EMPLOYEE' }).select('-password');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });
  res.json({ employee });
}

async function updateEmployee(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: errors.array() });
  const allowed = ['name', 'employeeId', 'email', 'mobile', 'department', 'designation', 'joiningDate', 'address', 'profileImageUrl', 'isActive'];
  const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
  const employee = await User.findOneAndUpdate({ _id: req.params.id, role: 'EMPLOYEE' }, updates, { new: true, runValidators: true }).select('-password');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });
  await AuditLog.create({ actorId: req.user._id, action: 'EMPLOYEE_UPDATED', entityType: 'USER', entityId: employee._id, details: updates, ipAddress: req.ip });
  res.json({ employee });
}

async function setStatus(req, res) {
  const employee = await User.findOneAndUpdate({ _id: req.params.id, role: 'EMPLOYEE' }, { isActive: req.body.isActive }, { new: true, runValidators: true }).select('-password');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });
  await AuditLog.create({ actorId: req.user._id, action: req.body.isActive ? 'EMPLOYEE_ACTIVATED' : 'EMPLOYEE_DEACTIVATED', entityType: 'USER', entityId: employee._id, ipAddress: req.ip });
  res.json({ employee });
}

async function resetPassword(req, res) {
  const password = temporaryPassword();
  const employee = await User.findOne({ _id: req.params.id, role: 'EMPLOYEE' }).select('+password');
  if (!employee) return res.status(404).json({ message: 'Employee not found' });
  employee.password = password; employee.mustChangePassword = true; await employee.save();
  await AuditLog.create({ actorId: req.user._id, action: 'EMPLOYEE_PASSWORD_RESET', entityType: 'USER', entityId: employee._id, ipAddress: req.ip });
  res.json({ temporaryPassword: password });
}

module.exports = { createEmployee, createAdmin, listEmployees, getEmployee, updateEmployee, setStatus, resetPassword };
