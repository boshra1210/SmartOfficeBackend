const mongoose = require('mongoose');
const Office = require('../models/Office');
const Activity = require('../models/Activity');

// Accepts "101", "OFF-101" or a real Mongo ObjectId.
async function findOffice(id) {
  if (mongoose.Types.ObjectId.isValid(id)) {
    const byId = await Office.findById(id);
    if (byId) return byId;
  }
  const clean = String(id).replace(/^OFF-/i, '');
  return Office.findOne({ $or: [{ officeId: clean }, { code: String(id) }] });
}

async function logActivity(payload) {
  return Activity.create({
    type: payload.type || 'SYSTEM',
    description: payload.description,
    detail: payload.detail || '',
    location: payload.location || '',
    officeId: payload.officeId || '',
    severity: payload.severity || 'NORMAL',
    node: payload.node || '',
    user: payload.user || '',
    timestamp: new Date(),
  });
}

module.exports = { findOffice, logActivity };
