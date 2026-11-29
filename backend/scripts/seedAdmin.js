
require('dotenv').config({
  path: require('path').join(__dirname, '..', '.env')
});

const mongoose = require('mongoose');
const connectDatabase = require('../config/database');
const User = require('../models/User');

const bcrypt = require('bcryptjs');

async function seed() {
  try {
    await connectDatabase();

    const email = (
      process.env.ADMIN_SEED_EMAIL ||
      process.env.ADMIN_EMAIL ||
      ''
    ).trim().toLowerCase();

    const password = process.env.ADMIN_SEED_PASSWORD;

    if (!email || !password) {
      throw new Error(
        'ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD are required'
      );
    }

    // Check admin using email
    const existing = await User.findOne({ email });

    if (existing) {
      console.log('Admin account already exists:', email);
      console.log('No changes made.');
      return;
    }

    // Check if another admin already exists
    const existingAdmin = await User.findOne({
      role: 'ADMIN'
    });

    if (existingAdmin) {
      console.log(
        'Another admin already exists:',
        existingAdmin.email
      );
      console.log(
        'Please use the existing admin account or update it securely.'
      );
      return;
    }

    // Create admin
    const admin = await User.create({
      name: 'System Administrator',
      employeeId: 'ADM001',
      email,
      password,
      role: 'ADMIN',
      department: 'Administration',
      joiningDate: new Date(),
      isActive: true,
      mustChangePassword: false
    });

    console.log('Admin created successfully!');
    console.log('Email:', admin.email);
    console.log('Role:', admin.role);

  } catch (error) {
    console.error('Admin seed error:', error.message);
    process.exitCode = 1;

  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

seed();
