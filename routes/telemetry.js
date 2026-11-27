const express = require('express');
const Telemetry = require('../models/Telemetry');
const Office = require('../models/Office');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const filter = req.query.officeId ? { officeId: req.query.officeId } : {};
    const limit = Math.min(Number(req.query.limit) || 50, 500);
    const readings = await Telemetry.find(filter).sort({ timestamp: -1 }).limit(limit);
    res.json({ success: true, count: readings.length, data: readings });
  } catch (err) { next(err); }
});

router.get('/history', async (req, res, next) => {
  try {
    const hours = Math.min(Number(req.query.hours) || 24, 168);
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const readings = await Telemetry.find({ timestamp: { $gte: since } })
      .sort({ timestamp: 1 });
    res.json({ success: true, count: readings.length, data: readings });
  } catch (err) { next(err); }
});

router.get('/office/:id', async (req, res, next) => {
  try {
    const readings = await Telemetry.find({ officeId: req.params.id })
      .sort({ timestamp: -1 })
      .limit(100);
    res.json({ success: true, count: readings.length, data: readings });
  } catch (err) { next(err); }
});

// Ingest a packet from an ESP32 edge node
router.post('/', async (req, res, next) => {
  try {
    const { officeId, node, temperature, humidity, co2, powerWatts, motion, rssi } = req.body;
    if (!officeId || temperature === undefined) {
      return res.status(400).json({ success: false, message: 'officeId and temperature are required' });
    }
    const reading = await Telemetry.create({
      officeId, node, temperature, humidity, co2, powerWatts, motion, rssi,
    });

    const office = await Office.findOne({ officeId });
    if (office) {
      office.temperature = temperature;
      if (humidity !== undefined) office.humidity = humidity;
      if (co2 !== undefined) office.co2 = co2;
      if (rssi !== undefined) office.rssi = rssi;
      office.lastSeen = new Date();
      await office.save();
    }

    res.status(201).json({ success: true, data: reading });
  } catch (err) { next(err); }
});

module.exports = router;
