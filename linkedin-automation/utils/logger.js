/**
 * logger.js - Utility: Timestamped Console Logger
 * Provides color-coded, timestamped log messages for the automation workflow.
 */

'use strict';

// ANSI color codes for terminal output
const COLORS = {
  reset:   '\x1b[0m',
  bright:  '\x1b[1m',
  cyan:    '\x1b[36m',
  green:   '\x1b[32m',
  yellow:  '\x1b[33m',
  red:     '\x1b[31m',
  magenta: '\x1b[35m',
  blue:    '\x1b[34m',
  gray:    '\x1b[90m',
};

/**
 * Returns the current timestamp in a readable format.
 * @returns {string} e.g. "2024-01-15 14:30:45"
 */
function getTimestamp() {
  return new Date().toLocaleString('en-IN', {
    year:   'numeric',
    month:  '2-digit',
    day:    '2-digit',
    hour:   '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

/**
 * Core log function.
 * @param {string} level  - Log level label (INFO, SUCCESS, WARN, ERROR, etc.)
 * @param {string} color  - ANSI color code
 * @param {...any} args   - Message parts to log
 */
function log(level, color, ...args) {
  const timestamp = `${COLORS.gray}[${getTimestamp()}]${COLORS.reset}`;
  const label     = `${color}${COLORS.bright}[${level}]${COLORS.reset}`;
  console.log(timestamp, label, ...args);
}

const logger = {
  /**
   * Informational messages – general workflow steps.
   */
  info(...args) {
    log('INFO', COLORS.cyan, ...args);
  },

  /**
   * Success messages – when a step completes correctly.
   */
  success(...args) {
    log('SUCCESS', COLORS.green, ...args);
  },

  /**
   * Warning messages – non-fatal issues to be aware of.
   */
  warn(...args) {
    log('WARN', COLORS.yellow, ...args);
  },

  /**
   * Error messages – failures and exceptions.
   */
  error(...args) {
    log('ERROR', COLORS.red, ...args);
  },

  /**
   * Debug messages – detailed info for troubleshooting.
   */
  debug(...args) {
    if (process.env.DEBUG === 'true') {
      log('DEBUG', COLORS.magenta, ...args);
    }
  },

  /**
   * Step / section header – visually separates workflow stages.
   * @param {string} title - Section title
   */
  step(title) {
    const line = '─'.repeat(60);
    console.log(`\n${COLORS.blue}${COLORS.bright}${line}${COLORS.reset}`);
    console.log(`${COLORS.blue}${COLORS.bright}  ▶  ${title}${COLORS.reset}`);
    console.log(`${COLORS.blue}${COLORS.bright}${line}${COLORS.reset}\n`);
  },

  /**
   * Prints a blank separator line.
   */
  separator() {
    console.log(`${COLORS.gray}${'─'.repeat(60)}${COLORS.reset}`);
  },
};

module.exports = logger;
