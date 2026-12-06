const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { requireAuth, signToken } = require('../middleware/auth');

const router = express.Router();
const ADMIN_EMAIL = 'admin@gmail.com';

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

async function ensureAdminAccount() {
  const email = ADMIN_EMAIL;
  const plainPassword = 'Admin@123';
  let user = await User.findOne({ email });

  if (!user) {
    const hashed = await bcrypt.hash(plainPassword, 10);
    user = await User.create({
      name: 'Admin',
      email,
      password: hashed, // bcrypt hash
      role: 'Admin',
    });
    console.log('[auth] Default admin account created:', email);
    return user;
  }

  let changed = false;

  // Repair legacy/plain-text passwords and guarantee the default admin credentials work.
  const looksHashed = typeof user.password === 'string' && /^\$2[aby]\$/.test(user.password);
  const passwordMatches = looksHashed
    ? await bcrypt.compare(plainPassword, user.password)
    : user.password === plainPassword;

  if (!passwordMatches || !looksHashed) {
    user.password = await bcrypt.hash(plainPassword, 10);
    changed = true;
  }

  if (user.role !== 'Admin') { user.role = 'Admin'; changed = true; }
  if (!user.name) { user.name = 'Admin'; changed = true; }

  if (changed) await user.save();
  return user;
}

router.post('/login', async (req, res, next) => {
  try {
    await ensureAdminAccount();

    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ success: false, message: 'Email and password are required' });

    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ success: false, message: 'Invalid email or password' });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ success: false, message: 'Invalid email or password' });

    const token = signToken(user);
    res.json({ success: true, data: { token, user: user.toSafeObject() } });
  } catch (err) { next(err); }
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ success: true, data: req.user.toSafeObject() });
});

router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const user = req.user;
    const name = req.body.name !== undefined ? String(req.body.name).trim() : user.name;
    const email = req.body.email !== undefined ? normalizeEmail(req.body.email) : user.email;
    const role = req.body.role !== undefined ? String(req.body.role).trim() : user.role;
    const password = req.body.password !== undefined ? String(req.body.password) : '';

    if (!name) return res.status(400).json({ success: false, message: 'Name is required' });
    if (!email) return res.status(400).json({ success: false, message: 'Email is required' });

    if (email !== user.email) {
      const exists = await User.findOne({ email, _id: { $ne: user._id } });
      if (exists) return res.status(409).json({ success: false, message: 'Email is already in use' });
    }

    user.name = name;
    user.email = email;
    user.role = role || user.role || 'Admin';
    if (password) {
      if (password.length < 6) return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
      user.password = await bcrypt.hash(password, 10);
    }

    await user.save();
    res.json({ success: true, data: user.toSafeObject() });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.ensureAdminAccount = ensureAdminAccount;
