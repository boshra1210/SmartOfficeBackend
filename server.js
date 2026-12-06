require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const http = require('http');
const connectDB = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { initSocket } = require('./realtime');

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

const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser clients (ESP32, curl, server-to-server) with no Origin header.
    if (!origin) return callback(null, true);

    const normalized = origin.replace(/\/$/, '');

    // No allowlist configured => reflect any origin.
    if (allowedOrigins.length === 0 || allowedOrigins.includes('*')) return callback(null, normalized);

    if (allowedOrigins.includes(normalized)) return callback(null, normalized);

    // Allow any Vercel deployment when explicitly enabled.
    if (process.env.ALLOW_VERCEL_ORIGINS === 'true' && /\.vercel\.app$/i.test(normalized)) {
      return callback(null, normalized);
    }

    // Fallback: reflect origin anyway to avoid opaque CORS failures from misconfigured env.
    // Lock down by setting CLIENT_ORIGIN to an exact allowlist.
    console.warn('[cors] Origin not in CLIENT_ORIGIN allowlist, allowing by default:', origin);
    return callback(null, normalized);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

const server = http.createServer(app);
initSocket(server, corsOptions);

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
  server.listen(PORT, () => {
    console.log(`[api] Smart Office API listening on http://localhost:${PORT}/api`);
    console.log(`[ws] Socket.IO ready on http://localhost:${PORT}`);
  });
});

module.exports = app;
