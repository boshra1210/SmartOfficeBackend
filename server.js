require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const offices = require('./routes/offices');
const employees = require('./routes/employees');
const activities = require('./routes/activities');
const telemetry = require('./routes/telemetry');
const system = require('./routes/system');
const auth = require('./routes/auth');
const { ensureAdminAccount } = require('./routes/auth');
const iot = require('./routes/iot');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',') : true,
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    service: 'smart-office-iot-api',
    mongo: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', auth);
app.use('/api/iot', iot);
app.use('/api/offices', offices);
app.use('/api/employees', employees);
app.use('/api/activities', activities);
app.use('/api/telemetry', telemetry);
app.use('/api', system);

app.use(notFound);
app.use(errorHandler);

connectDB().then(async () => {
  try {
    await ensureAdminAccount();
  } catch (err) {
    console.error('[auth] Failed to ensure default admin:', err.message);
  }
  app.listen(PORT, () => {
    console.log(`[api] Smart Office API listening on http://localhost:${PORT}/api`);
  });
});

module.exports = app;
