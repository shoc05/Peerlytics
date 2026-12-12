// Email for lecturer invitations, with the same SMTP_* settings as the reminder emails.
// Returns null without SMTP_USER/SMTP_PASS: the invite is still recorded, just not emailed.
import nodemailer from 'nodemailer';

export function createMailer(env = process.env) {
  const user = env.SMTP_USER;
  const pass = (env.SMTP_PASS || '').replace(/\s+/g, '');
  if (!user || !pass) return null;
  const port = Number(env.SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  const from = env.SMTP_FROM || user;
  return {
    async send(to, subject, text) {
      await transporter.sendMail({ from, to, subject, text });
    },
  };
}
