require('dotenv').config({
  path: require('path').join(__dirname, '..', '.env')
});

const mongoose = require('mongoose');
mongoose.set('autoIndex', false);

const connectDatabase = require('../config/database');
const User = require('../models/User');

async function migrate() {
  await connectDatabase();

  const indexes = await User.collection.indexes();
  for (const index of indexes) {
    const keys = Object.keys(index.key);
    if (index.name !== '_id_' && keys.length === 1 && ['employeeId', 'email'].includes(keys[0])) {
      await User.collection.dropIndex(index.name);
    }
  }

  const result = await User.collection.updateMany(
    { role: 'EMPLOYEE' },
    { $unset: { employeeId: '', email: '', department: '' } },
  );

  await User.collection.createIndex(
    { employeeId: 1 },
    { unique: true, partialFilterExpression: { role: 'ADMIN' }, name: 'admin_employee_id_unique' },
  );
  await User.collection.createIndex(
    { email: 1 },
    { unique: true, partialFilterExpression: { role: 'ADMIN' }, name: 'admin_email_unique' },
  );

  console.log(`Removed employee ID, email, and department from ${result.modifiedCount} employee account(s).`);
}

migrate()
  .catch((error) => {
    console.error('Employee field migration failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
