/**
 * linkedinLogin.js - Step 1: LinkedIn Login Automation
 *
 * Automates LinkedIn login using Playwright + Chromium.
 * Features:
 *  - Human-like typing delays
 *  - Explicit waits for page elements
 *  - Error screenshot capture
 *  - CAPTCHA / challenge detection
 *  - Retry mechanism
 */

'use strict';

require('dotenv').config();

const { chromium } = require('playwright');
const path         = require('path');
const fs           = require('fs');
const logger       = require('./utils/logger');

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const CONFIG = {
  loginUrl:         'https://www.linkedin.com/login',
  feedUrl:          'https://www.linkedin.com/feed/',
  screenshotsDir:   path.resolve(process.env.SCREENSHOTS_PATH || './screenshots'),
  headless:         process.env.HEADLESS === 'true',
  slowMo:           80,       // ms between Playwright actions (human-like)
  typingDelay:      { min: 80, max: 180 }, // ms between keystrokes
  maxRetries:       3,
  timeoutMs:        30_000,
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns a random integer between min and max (inclusive).
 */
function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Pauses execution for a random duration within a range.
 * Simulates human hesitation.
 */
async function humanDelay(minMs = 500, maxMs = 1500) {
  const delay = randomBetween(minMs, maxMs);
  logger.debug(`Human delay: ${delay}ms`);
  await new Promise(resolve => setTimeout(resolve, delay));
}

/**
 * Types text into an element with per-character delays (human typing simulation).
 * @param {import('playwright').Page} page
 * @param {string} selector - CSS selector
 * @param {string} text - Text to type
 */
async function humanType(page, selector, text) {
  await page.click(selector);
  await page.fill(selector, ''); // Clear existing value first
  for (const char of text) {
    await page.type(selector, char, {
      delay: randomBetween(CONFIG.typingDelay.min, CONFIG.typingDelay.max),
    });
  }
}

/**
 * Ensures the screenshots directory exists.
 */
function ensureScreenshotsDir() {
  if (!fs.existsSync(CONFIG.screenshotsDir)) {
    fs.mkdirSync(CONFIG.screenshotsDir, { recursive: true });
  }
}

/**
 * Saves a screenshot with a timestamped filename.
 * @param {import('playwright').Page} page
 * @param {string} label - Short description for the filename
 */
async function saveScreenshot(page, label) {
  try {
    ensureScreenshotsDir();
    const filename = `${label}_${Date.now()}.png`;
    const filepath = path.join(CONFIG.screenshotsDir, filename);
    await page.screenshot({ path: filepath, fullPage: true });
    logger.info(`Screenshot saved: ${filepath}`);
  } catch (err) {
    logger.warn(`Could not save screenshot: ${err.message}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// LinkedIn Login Logic
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Checks if the current page indicates a successful LinkedIn login.
 * @param {import('playwright').Page} page
 * @returns {Promise<boolean>}
 */
async function isLoggedIn(page) {
  try {
    // LinkedIn feed URL or presence of nav elements = logged in
    const url = page.url();
    if (url.includes('/feed') || url.includes('/mynetwork') || url.includes('/jobs')) {
      return true;
    }
    // Check for the global nav (only present when logged in)
    const navExists = await page.$('nav.global-nav') !== null;
    return navExists;
  } catch {
    return false;
  }
}

/**
 * Detects if LinkedIn is showing a verification / CAPTCHA challenge.
 * @param {import('playwright').Page} page
 * @returns {Promise<boolean>}
 */
async function isChallengeDetected(page) {
  const url = page.url();
  const challengeIndicators = [
    '/checkpoint/challenge',
    '/checkpoint/lg/login',
    '/uas/oauth',
    'captcha',
  ];
  return challengeIndicators.some(indicator => url.includes(indicator));
}

// ─────────────────────────────────────────────────────────────────────────────
// Selector Resolvers — LinkedIn changes their HTML; we try multiple fallbacks
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Finds the email input selector on the LinkedIn login page.
 * Tries multiple known selectors in priority order.
 */
async function resolveEmailSelector(page) {
  const candidates = [
    '#username',
    'input[name="session_key"]',
    'input[autocomplete="username"]',
    'input[type="text"]',
    'input[placeholder*="Email"]',
    'input[placeholder*="email"]',
    'input[placeholder*="phone"]',
  ];
  for (const sel of candidates) {
    try {
      await page.waitForSelector(sel, { state: 'visible', timeout: 5000 });
      logger.info(`Email field found with selector: ${sel}`);
      return sel;
    } catch { /* try next */ }
  }
  throw new Error('Could not find email input field on LinkedIn login page.');
}

/**
 * Finds the password input selector on the LinkedIn login page.
 */
async function resolvePasswordSelector(page) {
  const candidates = [
    '#password',
    'input[name="session_password"]',
    'input[autocomplete="current-password"]',
    'input[type="password"]',
  ];
  for (const sel of candidates) {
    try {
      await page.waitForSelector(sel, { state: 'visible', timeout: 5000 });
      logger.info(`Password field found with selector: ${sel}`);
      return sel;
    } catch { /* try next */ }
  }
  throw new Error('Could not find password input field on LinkedIn login page.');
}

/**
 * Finds the Sign In submit button selector on the LinkedIn login page.
 */
async function resolveSubmitSelector(page) {
  const candidates = [
    '[data-litms-control-urn="login-submit"]',
    'button[type="submit"]',
    'button:has-text("Sign in")',
    '.btn__primary--large',
    'input[type="submit"]',
  ];
  for (const sel of candidates) {
    try {
      await page.waitForSelector(sel, { state: 'visible', timeout: 5000 });
      logger.info(`Submit button found with selector: ${sel}`);
      return sel;
    } catch { /* try next */ }
  }
  throw new Error('Could not find Sign In button on LinkedIn login page.');
}

/**
 * Performs the actual login on the LinkedIn login page.

 * @param {import('playwright').Page} page
 * @param {string} email
 * @param {string} password
 */
async function performLogin(page, email, password) {
  logger.info('Navigating to LinkedIn login page...');
  await page.goto(CONFIG.loginUrl, { waitUntil: 'load', timeout: CONFIG.timeoutMs });
  // Extra wait for JS-rendered elements to appear
  await humanDelay(2000, 3000);

  // Wait for login form — try multiple selectors (LinkedIn updates their HTML often)
  const emailSelector = await resolveEmailSelector(page);

  // Add a natural pause before typing (like a human pausing to look at the form)
  await humanDelay(800, 1500);

  // Type email
  logger.info('Entering LinkedIn email...');
  await humanType(page, emailSelector, email);
  await humanDelay(400, 800);

  // Type password
  logger.info('Entering LinkedIn password...');
  const passwordSelector = await resolvePasswordSelector(page);
  await humanType(page, passwordSelector, password);
  await humanDelay(600, 1200);

  // Click the sign-in button
  logger.info('Clicking Sign In button...');
  const submitSelector = await resolveSubmitSelector(page);
  await page.click(submitSelector);

  // Wait for navigation to complete
  await page.waitForLoadState('load', { timeout: CONFIG.timeoutMs });
  await humanDelay(2000, 3000);
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API: launchBrowserAndLogin
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Launches a Chromium browser and logs into LinkedIn.
 * Returns the browser and page objects for use in subsequent automation steps.
 *
 * @returns {Promise<{ browser: import('playwright').Browser, page: import('playwright').Page }>}
 */
async function launchBrowserAndLogin() {
  const email    = process.env.LINKEDIN_EMAIL;
  const password = process.env.LINKEDIN_PASSWORD;

  if (!email || !password) {
    throw new Error(
      'LinkedIn credentials missing! Please set LINKEDIN_EMAIL and LINKEDIN_PASSWORD in .env'
    );
  }

  logger.step('STEP 1 — LinkedIn Login');

  // Launch Chromium with human-like settings
  logger.info(`Launching Chromium browser (headless: ${CONFIG.headless})...`);
  const browser = await chromium.launch({
    headless: CONFIG.headless,
    slowMo:   CONFIG.slowMo,
    args: [
      '--start-maximized',
      '--disable-blink-features=AutomationControlled', // Hide automation flag
      '--disable-infobars',
    ],
  });

  const context = await browser.newContext({
    viewport:  null, // Use full screen (requires --start-maximized)
    userAgent: [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'AppleWebKit/537.36 (KHTML, like Gecko)',
      'Chrome/124.0.0.0 Safari/537.36',
    ].join(' '),
  });

  const page = await context.newPage();

  // Attempt login with retry
  let lastError;
  for (let attempt = 1; attempt <= CONFIG.maxRetries; attempt++) {
    try {
      logger.info(`Login attempt ${attempt} of ${CONFIG.maxRetries}...`);

      await performLogin(page, email, password);

      // ── Check for CAPTCHA / security challenge ──────────────────────────
      if (await isChallengeDetected(page)) {
        await saveScreenshot(page, 'captcha_challenge');
        logger.warn('⚠️  LinkedIn security challenge detected!');
        logger.warn('    Please complete the verification manually in the browser.');
        logger.warn('    Waiting up to 60 seconds for manual completion...');

        // Give user time to manually solve the CAPTCHA
        await page.waitForURL(
          url => !url.includes('/checkpoint') && !url.includes('captcha'),
          { timeout: 60_000 }
        ).catch(() => {
          logger.error('Manual challenge was not completed in time.');
        });
      }

      // ── Verify login success ────────────────────────────────────────────
      if (await isLoggedIn(page)) {
        logger.success('✅ Successfully logged into LinkedIn!');
        logger.info(`Current URL: ${page.url()}`);
        await saveScreenshot(page, 'login_success');
        return { browser, page };
      }

      // ── Check for wrong password / error messages ───────────────────────
      const errorEl = await page.$('.alert-content') || await page.$('#error-for-password');
      if (errorEl) {
        const errorText = await errorEl.innerText().catch(() => 'Unknown error');
        throw new Error(`LinkedIn login error: ${errorText.trim()}`);
      }

      throw new Error('Login did not redirect to feed. Unknown state.');

    } catch (err) {
      lastError = err;
      logger.error(`Login attempt ${attempt} failed: ${err.message}`);
      await saveScreenshot(page, `login_error_attempt${attempt}`);

      if (attempt < CONFIG.maxRetries) {
        const waitTime = attempt * 3000;
        logger.info(`Waiting ${waitTime / 1000}s before retry...`);
        await humanDelay(waitTime, waitTime + 1000);
      }
    }
  }

  // All retries failed — close browser and throw
  await browser.close();
  throw new Error(`LinkedIn login failed after ${CONFIG.maxRetries} attempts: ${lastError?.message}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Standalone Test Runner
// ─────────────────────────────────────────────────────────────────────────────

// Run this file directly to test login: node linkedinLogin.js
if (require.main === module) {
  (async () => {
    let browser;
    try {
      const result = await launchBrowserAndLogin();
      browser = result.browser;
      logger.success('Login test complete. Browser will close in 5 seconds...');
      await new Promise(r => setTimeout(r, 5000));
    } catch (err) {
      logger.error('Login test failed:', err.message);
      process.exit(1);
    } finally {
      if (browser) await browser.close();
    }
  })();
}

module.exports = { launchBrowserAndLogin, saveScreenshot, humanDelay };
