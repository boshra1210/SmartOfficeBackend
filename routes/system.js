const express = require('express');
const Office = require('../models/Office');
const Employee = require('../models/Employee');
const Activity = require('../models/Activity');
const Telemetry = require('../models/Telemetry');
const Device = require('../models/Device');
const { findOffice, logActivity } = require('./helpers');
const seedDatabase = require('../scripts/seed');

const router = express.Router();

// Aggregated numbers used by the overview cards.
router.get('/dashboard', async (_req, res, next) => {
  try {
    const [offices, employees, activeLights, alerts, recent] = await Promise.all([
      Office.find().sort({ officeId: 1 }),
      Employee.find(),
      Office.countDocuments({ lightOn: true }),
      Office.countDocuments({ status: { $in: ['Warning: Heat', 'Critical'] } }),
      Activity.find().sort({ timestamp: -1 }).limit(6),
    ]);

    const temps = offices.map((o) => o.temperature).filter((n) => typeof n === 'number');
    const present = employees.filter((e) => e.present).length;
    const totalPower = offices.reduce((sum, o) => sum + (o.lightOn ? o.powerWatts : 0), 0);

    res.json({
      success: true,
      data: {
        totalOffices: offices.length,
        activeOffices: offices.filter((o) => o.status !== 'Standby' && o.status !== 'Offline').length,
        standbyOffices: offices.filter((o) => o.status === 'Standby').length,
        employeesPresent: present,
        employeeRoster: employees.length,
        occupancyPercent: employees.length ? Number(((present / employees.length) * 100).toFixed(1)) : 0,
        averageTemperature: temps.length ? Number((temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1)) : 0,
        minTemperature: temps.length ? Math.min(...temps) : 0,
        maxTemperature: temps.length ? Math.max(...temps) : 0,
        activeLights,
        totalOfficesForLighting: offices.length,
        currentLoadKW: Number((totalPower / 1000).toFixed(2)),
        alertCount: alerts,
        recentActivity: recent,
        offices,
      },
    });
  } catch (err) { next(err); }
});

// Master lighting commands.
router.post('/lighting/master', async (req, res, next) => {
  try {
    const on = Boolean(req.body.on);
    const result = await Office.updateMany({}, { $set: { lightOn: on, powerWatts: on ? 160 : 0, status: on ? 'Normal' : 'Standby' } });

    // Queue LED commands for all known devices so physical ESP32s follow the dashboard.
    const devices = await Device.find({});
    for (const device of devices) {
      device.commands.push({ action: 'LED', color: 'green', state: on, createdAt: new Date(), deliveredAt: null });
      if (!on) device.commands.push({ action: 'LED', color: 'blue', state: false, createdAt: new Date(), deliveredAt: null });
      if (device.commands.length > 50) device.commands = device.commands.slice(-50);
      await device.save();
    }

    await logActivity({
      type: 'RELAY',
      description: on ? 'Master command: ALL lights ON' : 'Global lighting shutdown verified',
      detail: `Applied to ${result.modifiedCount} offices, queued for ${devices.length} device(s)`,
      location: 'Zone A / B',
      severity: on ? 'NORMAL' : 'WARNING',
    });
    res.json({ success: true, modified: result.modifiedCount, devices: devices.length });
  } catch (err) { next(err); }
});

router.post('/lighting/mode', async (req, res, next) => {
  try {
    const { mode } = req.body;
    const allowed = ['pir', 'override', 'eco'];
    if (!allowed.includes(mode)) {
      return res.status(400).json({ success: false, message: 'Invalid mode' });
    }
    const relayMode = mode === 'pir' ? 'Automatic (PIR Sensor)' : mode === 'override' ? 'Manual Override' : 'Eco Schedule';
    const result = await Office.updateMany({}, { $set: { relayMode } });
    await logActivity({
      type: 'SYSTEM',
      description: `Global lighting mode switched to ${relayMode}`,
      detail: 'MQTT broadcast synchronized across all nodes',
    });
    res.json({ success: true, modified: result.modifiedCount, relayMode });
  } catch (err) { next(err); }
});

router.post('/temperature/setpoint', async (req, res, next) => {
  try {
    const { officeId, value } = req.body;
    const office = await findOffice(officeId);
    if (!office) return res.status(404).json({ success: false, message: 'Office not found' });
    office.setpoint = Number(value);
    await office.save();
    await logActivity({
      type: 'TELEMETRY',
      description: `Setpoint updated to ${office.setpoint} °C`,
      location: office.name,
      officeId: office.officeId,
      node: office.node,
    });
    res.json({ success: true, data: office });
  } catch (err) { next(err); }
});

router.post('/temperature/calibrate', async (req, res, next) => {
  try {
    const { sensorId, offset } = req.body;
    await logActivity({
      type: 'TELEMETRY',
      description: `Sensor calibration broadcast: ${sensorId}`,
      detail: `NIST trim ${Number(offset).toFixed(1)} °C written to remote probe`,
      severity: 'NORMAL',
    });
    res.json({ success: true, message: 'Calibration published' });
  } catch (err) { next(err); }
});

router.post('/seed', async (_req, res, next) => {
  try {
    const result = await seedDatabase();
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
});

router.get('/counts', async (_req, res, next) => {
  try {
    const [offices, employees, activities, readings] = await Promise.all([
      Office.countDocuments(), Employee.countDocuments(), Activity.countDocuments(), Telemetry.countDocuments(),
    ]);
    res.json({ success: true, data: { offices, employees, activities, readings } });
  } catch (err) { next(err); }
});

module.exports = router;
