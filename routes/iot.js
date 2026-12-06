const express = require('express');
const Office = require('../models/Office');
const Employee = require('../models/Employee');
const Telemetry = require('../models/Telemetry');
const Device = require('../models/Device');
const { logActivity } = require('./helpers');
const { emitOfficeUpdate, emitTelemetry, emitDeviceUpdate } = require('../realtime');

const router = express.Router();

function normalizeOfficeId(id) {
  return String(id || '').replace(/^office_/i, '').replace(/^OFF-/i, '').trim();
}

async function ensureOffice(officeId) {
  const clean = normalizeOfficeId(officeId);
  if (!clean) return null;
  let office = await Office.findOne({ officeId: clean });
  if (!office) {
    office = await Office.create({
      officeId: clean,
      code: `OFF-${clean}`,
      name: `Office ${clean}`,
      status: 'Normal',
      lightOn: false,
    });
  }
  return office;
}

async function ensureDevice(deviceId, officeId) {
  const did = String(deviceId || '').trim();
  if (!did) return null;
  const cleanOffice = normalizeOfficeId(officeId);
  let device = await Device.findOne({ deviceId: did });
  if (!device) {
    device = await Device.create({
      deviceId: did,
      officeId: cleanOffice,
      name: did,
      status: 'ONLINE',
      lastSeen: new Date(),
    });
  } else if (cleanOffice && device.officeId !== cleanOffice) {
    device.officeId = cleanOffice;
  }
  return device;
}

function ledStateFromBody(body) {
  const asBool = (v) => v === true || v === 'true' || v === 1 || v === '1';
  return {
    red: asBool(body.led_red),
    green: asBool(body.led_green),
    blue: asBool(body.led_blue),
  };
}

async function queueOfficeLedCommand(officeId, color, state) {
  const clean = normalizeOfficeId(officeId);
  if (!clean) return 0;
  const devices = await Device.find({ officeId: clean });
  let count = 0;
  for (const device of devices) {
    device.commands.push({ action: 'LED', color: String(color).toLowerCase(), state: Boolean(state), createdAt: new Date(), deliveredAt: null });
    if (device.commands.length > 50) device.commands = device.commands.slice(-50);
    await device.save();
    count += 1;
  }
  return count;
}

// POST /api/iot/sensors  (ESP32 -> backend)
router.post('/sensors', async (req, res, next) => {
  try {
    const deviceId = String(req.body.device_id || '').trim();
    const officeId = normalizeOfficeId(req.body.office_id);
    const temperature = Number(req.body.temperature);
    const humidity = Number(req.body.humidity);
    if (!deviceId || Number.isNaN(temperature) || Number.isNaN(humidity)) {
      return res.status(400).json({ success: false, message: 'device_id, temperature and humidity are required' });
    }

    const office = await ensureOffice(officeId);
    const leds = ledStateFromBody(req.body);

    if (office) {
      office.temperature = temperature;
      office.humidity = humidity;
      office.lightOn = leds.red || leds.green || leds.blue;
      office.status = temperature >= 30 ? 'Warning: Heat' : (temperature >= 27 ? 'Warning: Heat' : 'Normal');
      office.lastSeen = new Date();
      await office.save();
    }

    const device = await ensureDevice(deviceId, officeId);
    if (device) {
      device.officeId = officeId || device.officeId;
      device.status = String(req.body.device_status || 'ONLINE');
      device.lastSeen = new Date();
      device.lastSensorAt = new Date();
      device.temperature = temperature;
      device.humidity = humidity;
      device.ledRed = leds.red;
      device.ledGreen = leds.green;
      device.ledBlue = leds.blue;
      const undelivered = device.commands.filter((c) => !c.deliveredAt);
      const delivered = device.commands.filter((c) => c.deliveredAt).slice(-10);
      device.commands = [...delivered, ...undelivered];
      await device.save();
    }

    const reading = await Telemetry.create({
      officeId: officeId || office?.officeId || '',
      node: deviceId,
      temperature,
      humidity,
      lightOn: leds.red || leds.green || leds.blue,
      source: 'esp32',
    });

    if (temperature >= 30) {
      await logActivity({
        type: 'TELEMETRY',
        description: `High temperature alert: ${temperature.toFixed(1)}°C`,
        detail: `Humidity ${humidity.toFixed(1)}% reported by ${deviceId}`,
        location: office ? office.name : `Office ${officeId}`,
        officeId,
        severity: 'CRITICAL',
        node: deviceId,
      });
    }

    const officePayload = office ? office.toObject() : { officeId, temperature, humidity, lightOn: leds.red || leds.green || leds.blue, status: temperature >= 30 ? 'Warning: Heat' : 'Normal' };
    emitTelemetry(officeId || officePayload.officeId, reading.toObject ? reading.toObject() : reading);
    emitOfficeUpdate(officeId || officePayload.officeId, officePayload);
    emitDeviceUpdate(deviceId, { deviceId, officeId, temperature, humidity, ...leds, status: 'ONLINE', lastSeen: new Date().toISOString() });

    res.json({ success: true, data: { ok: true } });
  } catch (err) { next(err); }
});

// POST /api/iot/attendance/scan  (ESP32 RFID -> backend)
router.post('/attendance/scan', async (req, res, next) => {
  try {
    const uid = String(req.body.rfid_uid || '').trim().toUpperCase();
    const officeId = normalizeOfficeId(req.body.office_id);
    const deviceId = String(req.body.device_id || '').trim();
    if (!uid) return res.status(400).json({ success: false, message: 'rfid_uid is required' });

    await ensureDevice(deviceId, officeId);

    const employee = await Employee.findOne({ badgeId: uid });
    if (!employee) {
      await logActivity({
        type: 'ACCESS',
        description: 'Unauthorized RFID badge scan',
        detail: `UID ${uid}`,
        location: officeId ? `Office ${officeId}` : 'Entrance',
        officeId,
        severity: 'WARNING',
        node: deviceId,
      });
      return res.json({ status: 'UNAUTHORIZED', employee_name: 'Unknown', rfid_uid: uid });
    }

    employee.present = !employee.present;
    employee.lastScan = new Date();
    if (officeId) employee.officeId = officeId;
    await employee.save();

    const status = employee.present ? 'CHECK_IN' : 'CHECK_OUT';
    await logActivity({
      type: 'ACCESS',
      description: status === 'CHECK_IN' ? 'Employee checked in (RFID accepted)' : 'Employee checked out (RFID accepted)',
      detail: `UID ${uid}`,
      location: officeId ? `Office ${officeId}` : (employee.officeId ? `Office ${employee.officeId}` : 'Entrance'),
      officeId: officeId || employee.officeId,
      severity: 'NORMAL',
      node: deviceId,
      user: employee.name,
    });

    // Queue LED feedback for the scanning device.
    if (deviceId) {
      const device = await Device.findOne({ deviceId });
      if (device) {
        device.commands.push(
          { action: 'LED', color: 'green', state: status === 'CHECK_IN', createdAt: new Date(), deliveredAt: null },
          { action: 'LED', color: 'blue', state: status === 'CHECK_OUT', createdAt: new Date(), deliveredAt: null },
          { action: 'LED', color: 'red', state: false, createdAt: new Date(), deliveredAt: null },
        );
        if (device.commands.length > 50) device.commands = device.commands.slice(-50);
        await device.save();
      }
    }

    res.json({ status, employee_name: employee.name, employee_id: employee.employeeId, rfid_uid: uid });
  } catch (err) { next(err); }
});

// GET /api/iot/devices/:deviceId/commands  (ESP32 polls)
router.get('/devices/:deviceId/commands', async (req, res, next) => {
  try {
    const device = await ensureDevice(req.params.deviceId, req.query.office_id || '');
    if (!device) return res.status(400).json({ success: false, message: 'Invalid device id' });

    const pending = device.commands
      .filter((c) => !c.deliveredAt)
      .map((c) => ({ action: c.action || 'LED', color: c.color || '', state: Boolean(c.state) }));

    const now = new Date();
    device.commands.forEach((cmd) => { if (!cmd.deliveredAt) cmd.deliveredAt = now; });
    const undelivered = device.commands.filter((c) => !c.deliveredAt);
    const delivered = device.commands.filter((c) => c.deliveredAt).slice(-10);
    device.commands = [...delivered, ...undelivered];
    device.status = 'ONLINE';
    device.lastSeen = now;
    await device.save();

    res.json({ commands: pending });
  } catch (err) { next(err); }
});

// POST /api/iot/devices/:deviceId/commands  (dashboard/manual queue)
router.post('/devices/:deviceId/commands', async (req, res, next) => {
  try {
    const device = await ensureDevice(req.params.deviceId, req.body.office_id || '');
    if (!device) return res.status(400).json({ success: false, message: 'Invalid device id' });
    const action = String(req.body.action || 'LED').toUpperCase();
    const color = String(req.body.color || '').toLowerCase();
    const state = Boolean(req.body.state);
    device.commands.push({ action, color, state, createdAt: new Date(), deliveredAt: null });
    if (device.commands.length > 50) device.commands = device.commands.slice(-50);
    await device.save();
    res.status(201).json({ success: true, data: { queued: true, deviceId: device.deviceId } });
  } catch (err) { next(err); }
});

// GET /api/iot/devices
router.get('/devices', async (_req, res, next) => {
  try {
    const devices = await Device.find().sort({ lastSeen: -1 }).lean();
    res.json({
      success: true,
      data: devices.map((d) => ({
        ...d,
        pendingCommands: (d.commands || []).filter((c) => !c.deliveredAt).length,
        commands: undefined,
      })),
    });
  } catch (err) { next(err); }
});

// GET /api/iot/devices/:deviceId
router.get('/devices/:deviceId', async (req, res, next) => {
  try {
    const device = await Device.findOne({ deviceId: req.params.deviceId }).lean();
    if (!device) return res.status(404).json({ success: false, message: 'Device not found' });
    res.json({ success: true, data: { ...device, pendingCommands: (device.commands || []).filter((c) => !c.deliveredAt).length } });
  } catch (err) { next(err); }
});

// POST /api/iot/heartbeat  (ESP32 -> backend)
router.post('/heartbeat', async (req, res, next) => {
  try {
    const deviceId = String(req.body.device_id || '').trim();
    if (!deviceId) return res.status(400).json({ success: false, message: 'device_id is required' });
    const officeId = normalizeOfficeId(req.body.office_id);
    const device = await ensureDevice(deviceId, officeId);
    device.status = String(req.body.status || 'ONLINE');
    device.wifiRssi = req.body.wifi_rssi !== undefined ? Number(req.body.wifi_rssi) : device.wifiRssi;
    device.lastSeen = new Date();
    if (officeId) device.officeId = officeId;
    const undelivered = device.commands.filter((c) => !c.deliveredAt);
    const delivered = device.commands.filter((c) => c.deliveredAt).slice(-10);
    device.commands = [...delivered, ...undelivered];
    await device.save();

    if (officeId) {
      const office = await ensureOffice(officeId);
      if (office) {
        office.lastSeen = new Date();
        office.rssi = device.wifiRssi ?? office.rssi;
        if (office.status === 'Offline') office.status = 'Normal';
        await office.save();
      }
    }

    res.json({ success: true, data: { ok: true } });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.queueOfficeLedCommand = queueOfficeLedCommand;
module.exports.ensureDevice = ensureDevice;
