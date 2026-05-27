/**
 * csvHelper.js - Utility: CSV Read & Write Operations
 *
 * Handles all CSV operations for storing and reading recruiter data.
 * Uses the csv-writer and csv-parse libraries.
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const { createObjectCsvWriter } = require('csv-writer');
const { parse }                 = require('csv-parse/sync');
const fs                        = require('fs');
const path                      = require('path');
const logger                    = require('./logger');

// ─────────────────────────────────────────────────────────────────────────────
// CSV File Path
// ─────────────────────────────────────────────────────────────────────────────

const CSV_PATH = process.env.CSV_OUTPUT_PATH
  ? path.resolve(process.env.CSV_OUTPUT_PATH)
  : path.join(__dirname, '../data/recruiters.csv');

// CSV column definitions (header ID = JS key, title = column label)
const CSV_HEADERS = [
  { id: 'recruiter_name',    title: 'recruiter_name'    },
  { id: 'recruiter_email',   title: 'recruiter_email'   },
  { id: 'linkedin_profile',  title: 'linkedin_profile'  },
  { id: 'job_title',         title: 'job_title'         },
  { id: 'post_content',      title: 'post_content'      },
  { id: 'scraped_date',      title: 'scraped_date'      },
  { id: 'email_sent',        title: 'email_sent'        },
];

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Ensures the directory for the CSV file exists.
 */
function ensureDataDir() {
  const dir = path.dirname(CSV_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    logger.info(`Created data directory: ${dir}`);
  }
}

/**
 * Creates a csv-writer instance configured to APPEND to the CSV file.
 * If the file doesn't exist yet, it will write headers automatically.
 *
 * @param {boolean} append - Whether to append (true) or overwrite (false)
 * @returns {object} csv-writer instance
 */
function createWriter(append = true) {
  ensureDataDir();
  const fileExists = fs.existsSync(CSV_PATH);
  return createObjectCsvWriter({
    path:            CSV_PATH,
    header:          CSV_HEADERS,
    append:          append && fileExists,   // Only append if file already exists
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Saves an array of recruiter records to the CSV file.
 * Deduplicates by email before writing.
 *
 * @param {Object[]} recruiters - Array of recruiter data objects
 * @returns {Promise<number>} - Number of NEW records written
 */
async function saveRecruiters(recruiters) {
  if (!recruiters || recruiters.length === 0) {
    logger.warn('saveRecruiters: No recruiter data to save.');
    return 0;
  }

  // Read existing emails to prevent duplicates
  const existingEmails = getExistingEmails();
  logger.info(`Existing CSV contains ${existingEmails.size} unique email(s).`);

  // Filter out duplicate emails
  const newRecruiters = recruiters.filter(r => {
    if (!r.recruiter_email) return false;
    const emailKey = r.recruiter_email.toLowerCase().trim();
    if (existingEmails.has(emailKey)) {
      logger.warn(`Duplicate skipped: ${emailKey}`);
      return false;
    }
    return true;
  });

  if (newRecruiters.length === 0) {
    logger.warn('All recruiter emails already exist in CSV. Nothing new to save.');
    return 0;
  }

  // Normalize record fields
  const normalized = newRecruiters.map(r => ({
    recruiter_name:   (r.recruiter_name   || 'Unknown Recruiter').trim(),
    recruiter_email:  (r.recruiter_email  || '').toLowerCase().trim(),
    linkedin_profile: (r.linkedin_profile || '').trim(),
    job_title:        (r.job_title        || 'Java Developer').trim(),
    post_content:     (r.post_content     || '').replace(/\n/g, ' ').substring(0, 500),
    scraped_date:     r.scraped_date      || new Date().toISOString(),
    email_sent:       r.email_sent        || 'No',
  }));

  const writer = createWriter(true);
  await writer.writeRecords(normalized);

  logger.success(`Saved ${normalized.length} new recruiter(s) to CSV: ${CSV_PATH}`);
  return normalized.length;
}

/**
 * Reads all recruiter records from the CSV file.
 * @returns {Object[]} Array of recruiter objects
 */
function readRecruiters() {
  if (!fs.existsSync(CSV_PATH)) {
    logger.warn(`CSV file not found at: ${CSV_PATH}`);
    return [];
  }

  try {
    const content = fs.readFileSync(CSV_PATH, 'utf-8');
    const records = parse(content, {
      columns:           true,
      skip_empty_lines:  true,
      trim:              true,
    });
    logger.info(`Read ${records.length} recruiter(s) from CSV.`);
    return records;
  } catch (err) {
    logger.error('Failed to read CSV:', err.message);
    return [];
  }
}

/**
 * Returns a Set of all existing recruiter emails from the CSV (lowercase).
 * Used to prevent duplicate entries.
 * @returns {Set<string>}
 */
function getExistingEmails() {
  const recruiters = readRecruiters();
  return new Set(
    recruiters
      .filter(r => r.recruiter_email)
      .map(r => r.recruiter_email.toLowerCase().trim())
  );
}

/**
 * Reads recruiters who have NOT yet had an email sent to them.
 * Useful for the email sender step.
 * @returns {Object[]} Array of recruiter objects with email_sent !== 'Yes'
 */
function getPendingEmailRecruiters() {
  const all = readRecruiters();
  const pending = all.filter(r => r.email_sent !== 'Yes' && r.recruiter_email);
  logger.info(`Found ${pending.length} recruiter(s) with pending emails.`);
  return pending;
}

/**
 * Marks a specific recruiter's email_sent status to 'Yes' in the CSV.
 * Rewrites the entire CSV file with the updated record.
 *
 * @param {string} email - The recruiter's email address to mark
 */
async function markEmailSent(email) {
  const all = readRecruiters();
  const updated = all.map(r => {
    if (r.recruiter_email && r.recruiter_email.toLowerCase() === email.toLowerCase()) {
      return { ...r, email_sent: 'Yes' };
    }
    return r;
  });

  // Overwrite the CSV with updated data
  const writer = createWriter(false); // false = overwrite mode
  await writer.writeRecords(updated);
  logger.success(`Marked email as sent for: ${email}`);
}

/**
 * Returns a summary count of the CSV data.
 * @returns {{ total: number, sent: number, pending: number }}
 */
function getCSVSummary() {
  const all      = readRecruiters();
  const sent     = all.filter(r => r.email_sent === 'Yes').length;
  const pending  = all.filter(r => r.email_sent !== 'Yes').length;
  return { total: all.length, sent, pending };
}

module.exports = {
  saveRecruiters,
  readRecruiters,
  getExistingEmails,
  getPendingEmailRecruiters,
  markEmailSent,
  getCSVSummary,
  CSV_PATH,
};
