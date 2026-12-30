import nodemailer from 'nodemailer';

function transporter() {
  if (!process.env.SMTP_HOST || !process.env.MAIL_FROM) {
    const error = new Error('SMTP_HOST and MAIL_FROM must be configured to send email.');
    error.status = 503;
    throw error;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD
    } : undefined
  });
}

export function assertMailConfigured() {
  if (!process.env.SMTP_HOST || !process.env.MAIL_FROM) {
    const error = new Error('SMTP_HOST and MAIL_FROM must be configured to send email.');
    error.status = 503;
    throw error;
  }
}

export async function sendMail({ to, subject, text }) {
  await transporter().sendMail({ from: process.env.MAIL_FROM, to, subject, text });
}
