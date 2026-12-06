const express = require('express');
const Office = require('../models/Office');
const { findOffice, logActivity } = require('./helpers');
const { queueOfficeLedCommand } = require('./iot');

const router = express.Router();

router.get('/', async (_req, res, next) => {
  try {
    const offices = await Office.find().sort({ officeId: 1 });
    res.json({ success: true, count: offices.length, data: offices });
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const office = await findOffice(req.params.id);
    if (!office) return res.status(404).json({ success: false, message: 'Office not found' });
    res.json({ success: true, data: office });
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const {
      officeId, code, name, floor, node, ip, mac, lead, occupants, roster,
      temperature, humidity, lightOn, relayMode, powerWatts,
    } = req.body;

    if (!officeId || !name) {
      return res.status(400).json({ success: false, message: 'officeId and name are required' });
    }

    const office = await Office.create({
      officeId: String(officeId),
      code: code || `OFF-${officeId}`,
      name,
      floor: floor || 'FL-01',
      node: node || '',
      ip: ip || '',
      mac: mac || '',
      lead: lead || '',
      occupants: occupants || 0,
      roster: roster || 4,
      temperature: temperature || 22,
      humidity: humidity || 46,
      lightOn: Boolean(lightOn),
      relayMode: relayMode || 'Automatic (PIR Sensor)',
      powerWatts: powerWatts || 0,
    });

    await logActivity({
      type: 'SYSTEM',
      description: `New office zone registered: ${name}`,
      location: office.code,
      officeId: office.officeId,
      node: office.node,
    });

    res.status(201).json({ success: true, data: office });
  } catch (err) { next(err); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const office = await findOffice(req.params.id);
    if (!office) return res.status(404).json({ success: false, message: 'Office not found' });

    const allowed = [
      'name', 'floor', 'node', 'ip', 'mac', 'lead', 'occupants', 'roster',
      'temperature', 'humidity', 'co2', 'lightOn', 'relayMode', 'powerWatts',
      'dimmer', 'status', 'rssi', 'setpoint', 'tempOffset', 'humidityOffset', 'gpio',
    ];
    allowed.forEach((key) => {
      if (req.body[key] !== undefined) office[key] = req.body[key];
    });
    office.lastSeen = new Date();
    await office.save();

    res.json({ success: true, data: office });
  } catch (err) { next(err); }
});

// POST /api/offices/:id/relay  { on: true, dimmer: 80, color: "green" }
router.post('/:id/relay', async (req, res, next) => {
  try {
    const office = await findOffice(req.params.id);
    if (!office) return res.status(404).json({ success: false, message: 'Office not found' });

    const on = req.body.on === undefined ? !office.lightOn : Boolean(req.body.on);
    office.lightOn = on;
    if (req.body.dimmer !== undefined) office.dimmer = Number(req.body.dimmer);
    office.powerWatts = on ? (req.body.powerWatts ?? (office.powerWatts || 160)) : 0;
    office.status = on ? (office.status === 'Standby' ? 'Normal' : office.status) : 'Standby';
    office.lastSeen = new Date();
    await office.save();

    // Queue a command for the physical ESP32 device mapped to this office.
    const color = String(req.body.color || 'green').toLowerCase();
    const queued = await queueOfficeLedCommand(office.officeId, color, on);

    await logActivity({
      type: 'RELAY',
      description: `Light ${on ? 'switched ON' : 'switched OFF'} by Admin`,
      detail: queued > 0 ? `Command queued for ${queued} device(s) (LED ${color})` : `No device mapped to office ${office.officeId}; state saved`,
      location: office.name,
      officeId: office.officeId,
      node: office.node,
    });

    res.json({ success: true, data: office, queued });
  } catch (err) { next(err); }
});

// POST /api/offices/:id/calibrate { tempOffset, humidityOffset }
router.post('/:id/calibrate', async (req, res, next) => {
  try {
    const office = await findOffice(req.params.id);
    if (!office) return res.status(404).json({ success: false, message: 'Office not found' });

    if (req.body.tempOffset !== undefined) office.tempOffset = Number(req.body.tempOffset);
    if (req.body.humidityOffset !== undefined) office.humidityOffset = Number(req.body.humidityOffset);
    await office.save();

    await logActivity({
      type: 'TELEMETRY',
      description: `Sensor calibration stored for ${office.code}`,
      detail: `Offset ${office.tempOffset}°C / ${office.humidityOffset}% written to ESP32 NVS`,
      location: office.name,
      officeId: office.officeId,
      node: office.node,
    });

    res.json({ success: true, data: office });
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const office = await findOffice(req.params.id);
    if (!office) return res.status(404).json({ success: false, message: 'Office not found' });
    await office.deleteOne();
    res.json({ success: true, message: 'Office removed' });
  } catch (err) { next(err); }
});

module.exports = router;
