const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Office = require('../models/Office');
const Employee = require('../models/Employee');
const Activity = require('../models/Activity');
const Telemetry = require('../models/Telemetry');
const { offices, employees, activities, telemetry } = require('./seedData');

async function seedDatabase() {
  await Promise.all([
    ...offices.map((office) => Office.updateOne(
      { officeId: office.officeId },
      { $set: office },
      { upsert: true }
    )),
    ...employees.map((employee) => Employee.updateOne(
      { employeeId: employee.employeeId },
      { $set: employee },
      { upsert: true }
    )),
  ]);

  // Replace the live buffers so the demo always starts from a known state.
  await Activity.deleteMany({});
  await Telemetry.deleteMany({});
  await Activity.insertMany(activities);
  await Telemetry.insertMany(telemetry);

  return {
    offices: offices.length,
    employees: employees.length,
    activities: activities.length,
    telemetry: telemetry.length,
  };
}

if (require.main === module) {
  (async () => {
    await connectDB();
    try {
      const result = await seedDatabase();
      console.log('[seed] Completed:', result);
    } catch (err) {
      console.error('[seed] Failed:', err.message);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  })();
}

module.exports = seedDatabase;
