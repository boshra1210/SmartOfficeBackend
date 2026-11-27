const mongoose = require('mongoose');

const telemetrySchema = new mongoose.Schema(
  {
    officeId: { type: String, required: true, index: true },
    node: { type: String, default: '' },
    temperature: { type: Number, required: true },
    humidity: { type: Number, default: 0 },
    co2: { type: Number, default: 0 },
    powerWatts: { type: Number, default: 0 },
    motion: { type: Boolean, default: false },
    rssi: { type: Number, default: -64 },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Telemetry', telemetrySchema);
