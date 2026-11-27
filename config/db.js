require('dotenv').config();

const mongoose = require('mongoose');

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[db] MONGODB_URI is missing. Check backend/.env');
    return false;
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 20000,
      retryWrites: true,
      w: 'majority',
    });
    console.log(`[db] MongoDB connected: ${mongoose.connection.host}`);
    return true;
  } catch (err) {
    console.error('[db] MongoDB connection failed:', err.message);
    console.error('[db] API will start anyway. Verify the URI / Atlas IP whitelist, then restart.');
    return false;
  }
};

module.exports = connectDB;
