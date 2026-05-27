/**
 * emailExtractor.js - Utility: Extract email addresses from raw text
 *
 * Uses a robust regex pattern to find all email addresses hidden inside
 * LinkedIn post text. Also handles obfuscated emails like:
 *   "reach me at john [dot] doe [at] gmail [dot] com"
 */

'use strict';

const logger = require('./logger');

// ─────────────────────────────────────────────────────────────────────────────
// Email Regex Patterns
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Standard email regex.
 * Matches most valid email formats including subdomains, plus-tags, dots.
 */
const STANDARD_EMAIL_REGEX =
  /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;

/**
 * Obfuscated email patterns – people often disguise emails on LinkedIn to
 * avoid scraping bots. We normalize these before extracting.
 *
 * Examples this handles:
 *   john dot smith at gmail dot com
 *   john[dot]smith[at]gmail[dot]com
 *   john(dot)smith(at)gmail(dot)com
 *   john.smith AT gmail DOT com
 */
const OBFUSCATED_REPLACEMENTS = [
  // [at] / (at) / " at " → @
  { pattern: /\s*\[at\]\s*/gi,      replacement: '@' },
  { pattern: /\s*\(at\)\s*/gi,      replacement: '@' },
  { pattern: /\s+at\s+/gi,          replacement: '@' },
  { pattern: /\s*AT\s*/g,           replacement: '@' },
  // [dot] / (dot) / " dot " → .
  { pattern: /\s*\[dot\]\s*/gi,     replacement: '.' },
  { pattern: /\s*\(dot\)\s*/gi,     replacement: '.' },
  { pattern: /\s+dot\s+/gi,         replacement: '.' },
  { pattern: /\s*DOT\s*/g,          replacement: '.' },
];

// ─────────────────────────────────────────────────────────────────────────────
// Helper Functions
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Normalizes obfuscated email text by replacing common placeholders.
 * @param {string} text - Raw text potentially containing obfuscated emails
 * @returns {string} - Normalized text
 */
function normalizeObfuscatedText(text) {
  let normalized = text;
  for (const { pattern, replacement } of OBFUSCATED_REPLACEMENTS) {
    normalized = normalized.replace(pattern, replacement);
  }
  return normalized;
}

/**
 * Validates a single email address with basic sanity checks.
 * @param {string} email - Email string to validate
 * @returns {boolean}
 */
function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;

  // Must have exactly one @
  const parts = email.split('@');
  if (parts.length !== 2) return false;

  const [local, domain] = parts;

  // Local part must be non-empty and not start/end with a dot
  if (!local || local.startsWith('.') || local.endsWith('.')) return false;

  // Domain must have at least one dot and a valid TLD
  if (!domain || !domain.includes('.')) return false;
  const tld = domain.split('.').pop();
  if (!tld || tld.length < 2) return false;

  // Reject obviously broken patterns
  if (email.includes('..')) return false;

  return true;
}

/**
 * Removes known non-email patterns that regex might accidentally capture.
 * e.g., version strings like "1.0@something", image filenames, etc.
 * @param {string[]} emails - Raw extracted email array
 * @returns {string[]} - Filtered emails
 */
function filterFalsePositives(emails) {
  const blocked = [
    /\.(png|jpg|jpeg|gif|svg|webp|pdf|zip|mp4)$/i, // file extensions
    /^\d+@/,                                         // starts with number
    /example\.com$/i,                                // placeholder domains
    /test\.(com|org|net)$/i,                         // test domains
    /sentry\.io$/i,                                  // error tracking
    /localhost/i,
  ];

  return emails.filter(email => {
    for (const pattern of blocked) {
      if (pattern.test(email)) return false;
    }
    return true;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Export Functions
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extracts all email addresses from a block of text.
 * Handles both plain and obfuscated emails.
 *
 * @param {string} text - Raw post content or any text
 * @returns {string[]} - Array of unique, valid email addresses (lowercase)
 */
function extractEmails(text) {
  if (!text || typeof text !== 'string') return [];

  const allEmails = new Set();

  // 1. Extract standard emails from raw text
  const rawMatches = text.match(STANDARD_EMAIL_REGEX) || [];
  rawMatches.forEach(email => allEmails.add(email.toLowerCase().trim()));

  // 2. Normalize obfuscated text and extract again
  const normalized = normalizeObfuscatedText(text);
  if (normalized !== text) {
    const normalizedMatches = normalized.match(STANDARD_EMAIL_REGEX) || [];
    normalizedMatches.forEach(email => allEmails.add(email.toLowerCase().trim()));
  }

  // 3. Validate and filter
  const validEmails = [...allEmails]
    .filter(isValidEmail)
    .filter(email => filterFalsePositives([email]).length > 0);

  logger.debug(`Extracted ${validEmails.length} email(s) from text segment.`);

  return validEmails;
}

/**
 * Extracts the first (primary) email from text.
 * Useful when you only need one email per post.
 *
 * @param {string} text - Raw text
 * @returns {string|null} - First valid email or null
 */
function extractFirstEmail(text) {
  const emails = extractEmails(text);
  return emails.length > 0 ? emails[0] : null;
}

/**
 * Checks if the given text contains any email address.
 * @param {string} text - Text to check
 * @returns {boolean}
 */
function hasEmail(text) {
  return extractEmails(text).length > 0;
}

module.exports = {
  extractEmails,
  extractFirstEmail,
  hasEmail,
  isValidEmail,
};
