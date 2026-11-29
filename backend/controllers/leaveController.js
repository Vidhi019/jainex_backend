const { validationResult } = require('express-validator');
const LeaveRequest = require('../models/LeaveRequest');
const NotificationLog = require('../models/NotificationLog');
const AuditLog = require('../models/AuditLog');

async function applyLeave(req, res) {
  const errors = validationResult(req); if (!errors.isEmpty()) return res.status(400).json({ message: 'Validation failed', errors: errors.array() });
  const startDate = new Date(req.body.startDate), endDate = new Date(req.body.endDate);
  if (endDate < startDate) return res.status(400).json({ message: 'End date cannot be before start date' });
  const overlap = await LeaveRequest.findOne({ workerId: req.user._id, status: { $in: ['Pending', 'Approved'] }, startDate: { $lte: endDate }, endDate: { $gte: startDate } });
  if (overlap) return res.status(409).json({ message: 'An overlapping leave application already exists' });
  const numberOfDays = Math.floor((endDate - startDate) / 86400000) + 1;
  const leave = await LeaveRequest.create({ workerId: req.user._id, leaveType: req.body.leaveType, startDate, endDate, numberOfDays, reason: req.body.reason, documentUrl: req.body.documentUrl || '' });
  res.status(201).json({ leave });
}

async function myLeaves(req, res) { const leaves = await LeaveRequest.find({ workerId: req.user._id }).sort({ createdAt: -1 }); res.json({ leaves }); }
async function allLeaves(req, res) { const filter = {}; if (req.query.status) filter.status = req.query.status; const leaves = await LeaveRequest.find(filter).populate('workerId', 'name employeeId department').sort({ createdAt: -1 }); res.json({ leaves }); }
async function getLeave(req, res) { const leave = await LeaveRequest.findById(req.params.id).populate('workerId', 'name employeeId department'); if (!leave) return res.status(404).json({ message: 'Leave not found' }); if (req.user.role !== 'ADMIN' && String(leave.workerId._id) !== String(req.user._id)) return res.status(403).json({ message: 'Forbidden' }); res.json({ leave }); }
async function updateLeaveStatus(req, res) { const allowed = ['Approved', 'Rejected', 'Cancelled']; if (!allowed.includes(req.body.status)) return res.status(400).json({ message: 'Invalid leave status' }); const leave = await LeaveRequest.findByIdAndUpdate(req.params.id, { status: req.body.status, remarks: req.body.remarks || '', reviewedBy: req.user._id, reviewedAt: new Date() }, { new: true, runValidators: true }).populate('workerId', 'name employeeId department email'); if (!leave) return res.status(404).json({ message: 'Leave not found' }); await AuditLog.create({ actorId: req.user._id, action: `LEAVE_${req.body.status.toUpperCase()}`, entityType: 'LEAVE_REQUEST', entityId: leave._id, details: { remarks: req.body.remarks }, ipAddress: req.ip }); res.json({ leave }); }

module.exports = { applyLeave, myLeaves, allLeaves, getLeave, updateLeaveStatus };
