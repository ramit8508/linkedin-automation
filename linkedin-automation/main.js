/**
 * main.js — Full Automation Workflow Orchestrator
 *
 * This is the entry point for the LinkedIn automation system.
 * It coordinates all steps:
 *   Step 1 → LinkedIn Login (Playwright + Chromium)
 *   Step 2 → Search Posts & Scrape Recruiter Emails
 *   Step 3 → Send Automated Emails with Resume (Nodemailer)
 *
 * Usage:
 *   node main.js                             → Run with default keywords
 *   node main.js "Java Developer" "Contract" → Run with custom keywords
 *
 * Environment:
 *   Requires .env file — copy .env.example to .env and fill in credentials.
 */

'use strict';

// Load environment variables FIRST (before any module imports)
require('dotenv').config();

const { launchBrowserAndLogin } = require('./linkedinLogin');
const { searchAndScrape }       = require('./linkedinScraper');
const { sendAllEmails }         = require('./emailSender');
const { getCSVSummary, CSV_PATH } = require('./utils/csvHelper');
const logger                    = require('./utils/logger');

// ─────────────────────────────────────────────────────────────────────────────
// Banner
// ─────────────────────────────────────────────────────────────────────────────

function printBanner() {
  console.log('\n');
  console.log('\x1b[34m\x1b[1m╔══════════════════════════════════════════════════════════╗\x1b[0m');
  console.log('\x1b[34m\x1b[1m║       LinkedIn Automation — Internship Assignment         ║\x1b[0m');
  console.log('\x1b[34m\x1b[1m║       API 1: Job Post Scraper + Email Sender              ║\x1b[0m');
  console.log('\x1b[34m\x1b[1m╚══════════════════════════════════════════════════════════╝\x1b[0m');
  console.log('\x1b[90m  Built with: Node.js | Playwright | Nodemailer | CSV Writer\x1b[0m');
  console.log('\x1b[90m  Started at: ' + new Date().toLocaleString() + '\x1b[0m');
  console.log('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// Environment Validation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validates that required environment variables are present.
 * Exits early with a helpful message if anything is missing.
 */
function validateEnvironment() {
  const required = {
    LINKEDIN_EMAIL:    'LinkedIn email address',
    LINKEDIN_PASSWORD: 'LinkedIn password',
    GMAIL_EMAIL:       'Gmail email address',
    GMAIL_APP_PASSWORD:'Gmail App Password (from myaccount.google.com/apppasswords)',
  };

  const missing = [];
  for (const [key, description] of Object.entries(required)) {
    if (!process.env[key]) {
      missing.push(`  ❌ ${key} — ${description}`);
    }
  }

  if (missing.length > 0) {
    logger.error('Missing required environment variables:');
    missing.forEach(m => console.log(m));
    console.log('\n📋 Setup Instructions:');
    console.log('  1. Copy .env.example to .env');
    console.log('  2. Fill in all credentials');
    console.log('  3. For Gmail, use App Password (NOT your regular password)');
    console.log('     → https://myaccount.google.com/apppasswords\n');
    process.exit(1);
  }

  logger.success('Environment validation passed.');
}

// ─────────────────────────────────────────────────────────────────────────────
// Parse Command Line Arguments
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Reads optional keyword arguments from command line.
 * Example: node main.js "Java Developer" "Contract" "Remote"
 * Falls back to SEARCH_KEYWORDS from .env if no args provided.
 *
 * @returns {string[]|undefined} Keywords array or undefined (use .env defaults)
 */
function parseKeywords() {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    logger.info(`Using command-line keywords: [${args.join(', ')}]`);
    return args;
  }
  return undefined; // Will use SEARCH_KEYWORDS from .env
}

// ─────────────────────────────────────────────────────────────────────────────
// Graceful Cleanup
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Closes the browser safely, catching any errors.
 * @param {import('playwright').Browser|null} browser
 */
async function closeBrowser(browser) {
  if (browser) {
    try {
      await browser.close();
      logger.info('Browser closed successfully.');
    } catch (err) {
      logger.warn(`Error closing browser: ${err.message}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Workflow
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Runs the full automation pipeline:
 *   1. Validate environment
 *   2. Launch browser & login to LinkedIn
 *   3. Search posts & scrape recruiter emails → save to CSV
 *   4. Send automated emails to all pending recruiters
 *   5. Print final summary
 */
async function main() {
  printBanner();

  let browser = null;
  const startTime = Date.now();

  try {
    // ── Step 0: Validate environment ────────────────────────────────────────
    logger.step('STEP 0 — Environment Validation');
    validateEnvironment();

    // ── Parse CLI keywords ──────────────────────────────────────────────────
    const keywords = parseKeywords();

    // ── Step 1: LinkedIn Login ───────────────────────────────────────────────
    const { browser: b, page } = await launchBrowserAndLogin();
    browser = b;

    // ── Step 2: Search & Scrape ──────────────────────────────────────────────
    const recruiters = await searchAndScrape(page, keywords);

    if (recruiters.length === 0) {
      logger.warn('⚠️  No recruiter emails were found during scraping.');
      logger.warn('    This could be because:');
      logger.warn('    1. No recent posts contain email addresses (common on LinkedIn)');
      logger.warn('    2. Posts are loaded client-side and not yet visible');
      logger.warn('    3. LinkedIn may have rate-limited the session');
      logger.warn('    → Check screenshots/ folder for diagnostic images');
      logger.warn('    → You can still send emails if recruiters.csv has existing data');
    }

    // ── Close browser (not needed for email step) ────────────────────────────
    logger.info('Closing browser before email sending...');
    await closeBrowser(browser);
    browser = null;

    // ── Step 3: Send Emails ──────────────────────────────────────────────────
    const emailResult = await sendAllEmails();

    // ── Final Summary ─────────────────────────────────────────────────────────
    const elapsed    = ((Date.now() - startTime) / 1000).toFixed(1);
    const csvSummary = getCSVSummary();

    console.log('\n');
    console.log('\x1b[32m\x1b[1m╔══════════════════════════════════════════════════════════╗\x1b[0m');
    console.log('\x1b[32m\x1b[1m║                  AUTOMATION COMPLETE ✅                   ║\x1b[0m');
    console.log('\x1b[32m\x1b[1m╚══════════════════════════════════════════════════════════╝\x1b[0m');
    console.log(`\n  ⏱️  Total runtime:       ${elapsed} seconds`);
    console.log(`  🔍 Recruiters scraped:  ${recruiters.length}`);
    console.log(`  📊 CSV total records:   ${csvSummary.total}`);
    console.log(`  ✉️  Emails sent:         ${emailResult.sent}`);
    console.log(`  ❌ Emails failed:       ${emailResult.failed}`);
    console.log(`  📁 CSV file:            ${CSV_PATH}`);
    console.log('\n');

    process.exit(0);

  } catch (err) {
    logger.error('FATAL ERROR in main workflow:', err.message);
    logger.error(err.stack);

    console.log('\n');
    console.log('\x1b[31m\x1b[1m╔══════════════════════════════════════════════════════════╗\x1b[0m');
    console.log('\x1b[31m\x1b[1m║                   AUTOMATION FAILED ❌                    ║\x1b[0m');
    console.log('\x1b[31m\x1b[1m╚══════════════════════════════════════════════════════════╝\x1b[0m');
    console.log(`\n  Error: ${err.message}`);
    console.log('  Check screenshots/ folder for visual diagnostics.\n');

    process.exit(1);

  } finally {
    // Always ensure browser is closed
    await closeBrowser(browser);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Entry Point
// ─────────────────────────────────────────────────────────────────────────────

main();
