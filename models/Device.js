const mongoose = require('mongoose');

const commandSchema = new mongoose.Schema({
  action: { type: String, default: 'LED' },
  color: { type: String, default: '' },
  state: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
  deliveredAt: { type: Date, default: null },
}, { _id: true });

const deviceSchema = new mongoose.Schema({
  deviceId: { type: String, required: true, unique: true, index: true },
  officeId: { type: String, default: '' },
  name: { type: String, default: '' },
  status: { type: String, default: 'OFFLINE' },
  wifiRssi: { type: Number, default: null },
  lastSeen: { type: Date, default: null },
  lastSensorAt: { type: Date, default: null },
  temperature: { type: Number, default: null },
  humidity: { type: Number, default: null },
  ledRed: { type: Boolean, default: false },
  ledGreen: { type: Boolean, default: false },
  ledBlue: { type: Boolean, default: false },
  commands: { type: [commandSchema], default: [] },
}, { timestamps: true });

module.exports = mongoose.model('Device', deviceSchema);
