const mongoose = require('mongoose');

const employeeSchema = new mongoose.Schema(
  {
    employeeId: { type: String, required: true, unique: true, index: true }, // "EMP-0042"
    name: { type: String, required: true },
    role: { type: String, default: '' },
    department: { type: String, default: '' },
    officeId: { type: String, default: '' },
    badgeId: { type: String, default: '' },
    present: { type: Boolean, default: false },
    lastScan: { type: Date, default: Date.now },
    avatar: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Employee', employeeSchema);
