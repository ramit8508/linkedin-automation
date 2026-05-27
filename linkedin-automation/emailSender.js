/**
 * emailSender.js - Step 3: Automated Email Sender via Gmail SMTP (Nodemailer)
 *
 * Reads recruiter data from CSV and sends professional emails with resume attached.
 * Features:
 *  - Gmail SMTP via Nodemailer (App Password authentication)
 *  - Personalized email for each recruiter
 *  - PDF resume attachment
 *  - Marks sent emails in CSV to prevent re-sending
 *  - Retry mechanism per email
 *  - Configurable delay between emails (avoid spam flags)
 *  - HTML + plain-text email body
 */

'use strict';

require('dotenv').config();

const nodemailer                       = require('nodemailer');
const fs                               = require('fs');
const path                             = require('path');
const { getPendingEmailRecruiters,
        markEmailSent,
        getCSVSummary }                = require('./utils/csvHelper');
const logger                           = require('./utils/logger');

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const CONFIG = {
  senderName:      process.env.SENDER_NAME       || 'Candidate',
  gmailEmail:      process.env.GMAIL_EMAIL        || '',
  gmailPassword:   process.env.GMAIL_APP_PASSWORD || '',  // Gmail App Password
  resumePath:      path.resolve(process.env.RESUME_PATH || './assets/resume.pdf'),
  emailSubject:    process.env.EMAIL_SUBJECT || 'Application for Java Developer Contract Position',
  delayBetweenEmails: 3000,   // 3 seconds between each email
  maxRetries:         2,
};

// ─────────────────────────────────────────────────────────────────────────────
// Email Template
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generates a personalized plain-text email body.
 * @param {string} recruiterName - Recruiter's name
 * @returns {string} Plain text email body
 */
function buildPlainText(recruiterName) {
  const greeting = recruiterName && recruiterName !== 'Unknown Recruiter'
    ? `Dear ${recruiterName}`
    : 'Dear Recruiter';

  return `${greeting},

I hope you are doing well.

I came across your LinkedIn post regarding the Java Developer Contract opportunity. I am interested in applying for this position.

Please find my resume attached for your consideration.

I have strong experience in Java development and am immediately available for contract engagements. I would welcome the opportunity to discuss how my skills and experience align with your requirements.

Looking forward to hearing from you.

Best Regards,
${CONFIG.senderName}
`;
}

/**
 * Generates a personalized HTML email body.
 * @param {string} recruiterName - Recruiter's name
 * @returns {string} HTML email body
 */
function buildHtmlBody(recruiterName) {
  const greeting = recruiterName && recruiterName !== 'Unknown Recruiter'
    ? `Dear ${recruiterName}`
    : 'Dear Recruiter';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Job Application</title>
  <style>
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      font-size: 15px;
      line-height: 1.7;
      color: #2d2d2d;
      background: #f5f5f5;
      margin: 0;
      padding: 20px;
    }
    .container {
      max-width: 620px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 8px;
      padding: 40px 44px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .header {
      border-bottom: 3px solid #0077B5;
      padding-bottom: 16px;
      margin-bottom: 28px;
    }
    .header h2 {
      margin: 0;
      color: #0077B5;
      font-size: 20px;
    }
    p {
      margin: 0 0 16px 0;
    }
    .highlight {
      background: #f0f7ff;
      border-left: 4px solid #0077B5;
      padding: 12px 16px;
      border-radius: 4px;
      margin: 20px 0;
    }
    .footer {
      border-top: 1px solid #e8e8e8;
      margin-top: 30px;
      padding-top: 18px;
      color: #888;
      font-size: 13px;
    }
    .signature {
      margin-top: 24px;
      font-weight: bold;
      color: #333;
    }
    .linkedin-badge {
      display: inline-block;
      background: #0077B5;
      color: white;
      padding: 4px 10px;
      border-radius: 4px;
      font-size: 12px;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h2>Job Application — Java Developer (Contract)</h2>
    </div>

    <p>${greeting},</p>

    <p>I hope you are doing well.</p>

    <p>
      I came across your <strong>LinkedIn post</strong> regarding the
      <strong>Java Developer Contract opportunity</strong>. I am excited to express
      my interest in applying for this position.
    </p>

    <div class="highlight">
      <strong>📎 Resume Attached</strong> — Please find my resume attached for your
      consideration. I am immediately available for contract engagements.
    </div>

    <p>
      I bring hands-on experience in Java development and would welcome the
      opportunity to discuss how my skills and experience align with your
      requirements.
    </p>

    <p>Looking forward to hearing from you.</p>

    <div class="signature">
      Best Regards,<br>
      ${CONFIG.senderName}
    </div>

    <div class="footer">
      This email was sent in response to a LinkedIn post. If you received this in
      error, please disregard it.
    </div>
  </div>
</body>
</html>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Nodemailer Transporter
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Creates and verifies a Nodemailer transporter using Gmail SMTP.
 * Uses App Password (not regular password) for security.
 * @returns {Promise<import('nodemailer').Transporter>}
 */
async function createTransporter() {
  if (!CONFIG.gmailEmail || !CONFIG.gmailPassword) {
    throw new Error(
      'Gmail credentials missing! Set GMAIL_EMAIL and GMAIL_APP_PASSWORD in .env\n' +
      'Generate App Password at: https://myaccount.google.com/apppasswords'
    );
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: CONFIG.gmailEmail,
      pass: CONFIG.gmailPassword,  // Gmail App Password (16-char code)
    },
    tls: {
      rejectUnauthorized: false,
    },
  });

  // Verify connection
  logger.info('Verifying Gmail SMTP connection...');
  await transporter.verify();
  logger.success('Gmail SMTP connection verified successfully.');

  return transporter;
}

// ─────────────────────────────────────────────────────────────────────────────
// Single Email Sender
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Sends a single email to a recruiter.
 * @param {import('nodemailer').Transporter} transporter
 * @param {Object} recruiter - Recruiter data from CSV
 * @returns {Promise<boolean>} - true if sent, false if failed
 */
async function sendEmailToRecruiter(transporter, recruiter) {
  const { recruiter_email, recruiter_name } = recruiter;

  // Validate email before sending
  if (!recruiter_email) {
    logger.warn('Skipping recruiter with no email.');
    return false;
  }

  // Validate resume file exists
  if (!fs.existsSync(CONFIG.resumePath)) {
    throw new Error(
      `Resume file not found at: ${CONFIG.resumePath}\n` +
      'Please add your resume PDF to the assets/ folder and update RESUME_PATH in .env'
    );
  }

  const mailOptions = {
    from:    `"${CONFIG.senderName}" <${CONFIG.gmailEmail}>`,
    to:      recruiter_email,
    subject: CONFIG.emailSubject,
    text:    buildPlainText(recruiter_name),
    html:    buildHtmlBody(recruiter_name),
    attachments: [
      {
        filename:    'Resume.pdf',
        path:        CONFIG.resumePath,
        contentType: 'application/pdf',
      },
    ],
  };

  // Retry loop
  for (let attempt = 1; attempt <= CONFIG.maxRetries; attempt++) {
    try {
      logger.info(`Sending email to: ${recruiter_email} (Attempt ${attempt})...`);
      const info = await transporter.sendMail(mailOptions);
      logger.success(`✅ Email sent to ${recruiter_email} | Message ID: ${info.messageId}`);
      return true;
    } catch (err) {
      logger.error(`Attempt ${attempt} failed for ${recruiter_email}: ${err.message}`);
      if (attempt < CONFIG.maxRetries) {
        await new Promise(r => setTimeout(r, 2000 * attempt));
      }
    }
  }

  logger.error(`Failed to send email to ${recruiter_email} after ${CONFIG.maxRetries} attempts.`);
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Export: sendAllEmails
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Main function to send emails to all pending recruiters from CSV.
 * Reads CSV, sends emails, marks sent records, and prints a summary.
 *
 * @returns {Promise<{ sent: number, failed: number, skipped: number }>}
 */
async function sendAllEmails() {
  logger.step('STEP 3 — Send Automated Emails to Recruiters');

  // ── Read pending recruiters from CSV ──────────────────────────────────────
  const recruiters = getPendingEmailRecruiters();

  if (recruiters.length === 0) {
    logger.warn('No pending recruiters found in CSV. Nothing to email.');
    logger.info('Run the scraper first to populate the CSV with recruiter emails.');
    return { sent: 0, failed: 0, skipped: 0 };
  }

  logger.info(`Found ${recruiters.length} recruiter(s) to email.`);

  // ── Create SMTP transporter ───────────────────────────────────────────────
  const transporter = await createTransporter();

  let sent    = 0;
  let failed  = 0;
  let skipped = 0;

  // ── Send email to each recruiter ─────────────────────────────────────────
  for (let i = 0; i < recruiters.length; i++) {
    const recruiter = recruiters[i];
    logger.separator();
    logger.info(`[${i + 1}/${recruiters.length}] Processing: ${recruiter.recruiter_name} <${recruiter.recruiter_email}>`);

    const success = await sendEmailToRecruiter(transporter, recruiter);

    if (success) {
      sent++;
      // Mark as sent in CSV to prevent re-sending
      await markEmailSent(recruiter.recruiter_email);
    } else {
      failed++;
    }

    // Delay between emails to avoid Gmail rate limits / spam flags
    if (i < recruiters.length - 1) {
      logger.info(`Waiting ${CONFIG.delayBetweenEmails / 1000}s before next email...`);
      await new Promise(r => setTimeout(r, CONFIG.delayBetweenEmails));
    }
  }

  // ── Final Summary ─────────────────────────────────────────────────────────
  logger.separator();
  logger.step('Email Sending Summary');
  logger.success(`✅ Sent:    ${sent}`);
  if (failed > 0)  logger.error(`❌ Failed:  ${failed}`);
  if (skipped > 0) logger.warn( `⏭️  Skipped: ${skipped}`);

  const csvSummary = getCSVSummary();
  logger.info(`CSV Status — Total: ${csvSummary.total} | Sent: ${csvSummary.sent} | Pending: ${csvSummary.pending}`);

  return { sent, failed, skipped };
}

// ─────────────────────────────────────────────────────────────────────────────
// Standalone Test Runner
// ─────────────────────────────────────────────────────────────────────────────

if (require.main === module) {
  (async () => {
    try {
      const result = await sendAllEmails();
      logger.info('Email test complete.', result);
    } catch (err) {
      logger.error('Email sending failed:', err.message);
      process.exit(1);
    }
  })();
}

module.exports = { sendAllEmails };
