const mongoose = require('mongoose');

const officeSchema = new mongoose.Schema(
  {
    officeId: { type: String, required: true, unique: true, index: true }, // "101"
    code: { type: String, required: true, unique: true }, // "OFF-101"
    name: { type: String, required: true },
    floor: { type: String, default: 'FL-01' },
    node: { type: String, default: '' },
    ip: { type: String, default: '' },
    mac: { type: String, default: '' },
    lead: { type: String, default: '' },
    occupants: { type: Number, default: 0 },
    roster: { type: Number, default: 4 },
    temperature: { type: Number, default: 22 },
    humidity: { type: Number, default: 46 },
    co2: { type: Number, default: 480 },
    lightOn: { type: Boolean, default: false },
    relayMode: {
      type: String,
      enum: ['Automatic (PIR Sensor)', 'Manual Override', 'Eco Schedule'],
      default: 'Automatic (PIR Sensor)',
    },
    powerWatts: { type: Number, default: 0 },
    dimmer: { type: Number, default: 80, min: 0, max: 100 },
    status: {
      type: String,
      enum: ['Normal', 'Warning: Heat', 'Critical', 'Standby', 'Offline'],
      default: 'Normal',
    },
    rssi: { type: Number, default: -64 },
    setpoint: { type: Number, default: 22 },
    tempOffset: { type: Number, default: 0 },
    humidityOffset: { type: Number, default: 0 },
    gpio: { type: String, default: 'GPIO 26 / GPIO 27' },
    lastSeen: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Office', officeSchema);
