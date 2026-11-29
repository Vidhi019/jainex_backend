const nodemailer = require('nodemailer');
const NotificationLog = require('../models/NotificationLog');

async function sendNotification({ type, recipient, subject, html, payload, attachments = [] }) {
  const log = await NotificationLog.create({ type, recipient, subject, payload, status: 'PENDING', attempts: 1 });
  try {
    const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) throw new Error('SMTP is not fully configured');
    if (!recipient) throw new Error('Notification recipient is not configured');

    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    await transporter.sendMail({
      from: process.env.SMTP_FROM || SMTP_USER,
      to: recipient,
      subject,
      html,
      attachments,
      headers: { 'X-Notification-Type': type },
    });

    log.status = 'SENT'; log.sentAt = new Date(); await log.save();
  } catch (error) {
    log.status = 'FAILED'; log.error = error.message; await log.save();
  }
  return log;
}

module.exports = { sendNotification };
