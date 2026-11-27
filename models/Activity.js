const mongoose = require('mongoose');

const activitySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['ACCESS', 'RELAY', 'TELEMETRY', 'ALERT', 'SYSTEM'],
      default: 'SYSTEM',
      index: true,
    },
    description: { type: String, required: true },
    detail: { type: String, default: '' },
    location: { type: String, default: '' },
    officeId: { type: String, default: '' },
    severity: {
      type: String,
      enum: ['NORMAL', 'WARNING', 'CRITICAL'],
      default: 'NORMAL',
      index: true,
    },
    node: { type: String, default: '' },
    user: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Activity', activitySchema);
