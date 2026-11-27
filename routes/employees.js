const express = require('express');
const Employee = require('../models/Employee');
const { logActivity } = require('./helpers');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const employees = await Employee.find().sort({ name: 1 });
    res.json({ success: true, count: employees.length, data: employees });
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const { employeeId, name, role, department, officeId, badgeId } = req.body;
    if (!employeeId || !name) {
      return res.status(400).json({ success: false, message: 'employeeId and name are required' });
    }
    const employee = await Employee.create({
      employeeId, name, role, department, officeId, badgeId,
    });
    res.status(201).json({ success: true, data: employee });
  } catch (err) { next(err); }
});

// POST /api/employees/:id/scan — RFID badge swipe, toggles presence
router.post('/:id/scan', async (req, res, next) => {
  try {
    let employee = await Employee.findOne({ employeeId: req.params.id });
    if (!employee && require('mongoose').Types.ObjectId.isValid(req.params.id)) {
      employee = await Employee.findById(req.params.id);
    }
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' });

    employee.present = !employee.present;
    employee.lastScan = new Date();
    await employee.save();

    await logActivity({
      type: 'ACCESS',
      description: employee.present ? 'Employee entered office (RFID accepted)' : 'Employee exited office (RFID accepted)',
      detail: 'Door strike released for 2.5s',
      location: employee.officeId ? `Office ${employee.officeId}` : 'Main entrance',
      officeId: employee.officeId,
      user: employee.name,
    });

    res.json({ success: true, data: employee });
  } catch (err) { next(err); }
});

module.exports = router;
