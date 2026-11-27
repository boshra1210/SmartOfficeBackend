const express = require('express');
const Activity = require('../models/Activity');
const { logActivity } = require('./helpers');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.type && req.query.type !== 'ALL') filter.type = req.query.type;
    if (req.query.severity && req.query.severity !== 'ALL') filter.severity = req.query.severity;
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const activities = await Activity.find(filter).sort({ timestamp: -1 }).limit(limit);
    const total = await Activity.countDocuments(filter);
    res.json({ success: true, count: activities.length, total, data: activities });
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const activity = await logActivity(req.body);
    res.status(201).json({ success: true, data: activity });
  } catch (err) { next(err); }
});

// Simulate incoming MQTT events from the hardware test bench
router.post('/simulate', async (req, res, next) => {
  try {
    const kind = req.body.kind === 'alert' ? 'alert' : 'badge';
    const now = new Date();
    const activity = kind === 'alert'
      ? await logActivity({
          type: 'TELEMETRY',
          description: 'Temperature warning detected',
          detail: 'Server Closet A exceeded 27.2°C [27.4°C recorded] - fan bank activated',
          location: 'Server Closet A',
          officeId: '109',
          severity: 'CRITICAL',
          node: 'ESP32-Node-09',
          timestamp: now,
        })
      : await logActivity({
          type: 'ACCESS',
          description: 'Employee entered an office',
          detail: 'Simulated RFID badge swipe - door strike 2.5s opened',
          location: 'Conference Rm 204',
          officeId: '204',
          severity: 'NORMAL',
          node: 'ESP32-Node-12',
          user: 'Wokwi Test Badge',
          timestamp: now,
        });

    res.status(201).json({ success: true, data: activity });
  } catch (err) { next(err); }
});

router.delete('/', async (_req, res, next) => {
  try {
    await Activity.deleteMany({});
    res.json({ success: true, message: 'Activity buffer cleared' });
  } catch (err) { next(err); }
});

module.exports = router;
