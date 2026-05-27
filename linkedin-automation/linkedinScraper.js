/**
 * linkedinScraper.js - Step 2: LinkedIn Post/Job Scraper
 *
 * Fixed for LinkedIn 2026 UI. Uses full-page text extraction strategy
 * which is more resilient to LinkedIn HTML changes.
 */

'use strict';

require('dotenv').config();

const { saveScreenshot, humanDelay } = require('./linkedinLogin');
const { extractEmails, hasEmail }    = require('./utils/emailExtractor');
const { saveRecruiters }             = require('./utils/csvHelper');
const logger                         = require('./utils/logger');

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const CONFIG = {
  searchKeywords: (process.env.SEARCH_KEYWORDS || 'Java Developer,Contract')
    .split(',')
    .map(k => k.trim()),

  maxPages:       parseInt(process.env.MAX_PAGES || '3', 10),
  scrollsPerPage: 6,

  delays: {
    afterSearch:  4000,
    betweenPosts: 400,
    betweenPages: 5000,
    scrollWait:   2000,
    afterExpand:  1500,
  },

  searchBaseUrl: 'https://www.linkedin.com/search/results/content/',
};

// ─────────────────────────────────────────────────────────────────────────────
// Build Search URL
// ─────────────────────────────────────────────────────────────────────────────

function buildSearchUrl(keywords) {
  const query = encodeURIComponent(keywords.join(' '));
  return `${CONFIG.searchBaseUrl}?keywords=${query}&origin=GLOBAL_SEARCH_HEADER&sortBy=DD`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Scroll to load more posts
// ─────────────────────────────────────────────────────────────────────────────

async function scrollToLoadMore(page, times = 6) {
  for (let i = 0; i < times; i++) {
    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 1.2));
    await humanDelay(CONFIG.delays.scrollWait, CONFIG.delays.scrollWait + 800);
    logger.debug(`Scrolled ${i + 1}/${times}`);
  }
  // Scroll back to top so selectors can find everything
  await page.evaluate(() => window.scrollTo(0, 0));
  await humanDelay(1000, 1500);
}

// ─────────────────────────────────────────────────────────────────────────────
// Apply 24h Date Filter
// ─────────────────────────────────────────────────────────────────────────────

async function applyDateFilter(page) {
  try {
    logger.info('Attempting to apply "Past 24 hours" date filter...');
    // LinkedIn 2026: "Date posted" dropdown button
    const filterBtn = page.locator('button:has-text("Date posted")').first();
    if (await filterBtn.isVisible({ timeout: 5000 })) {
      await filterBtn.click();
      await humanDelay(1000, 1500);

      const pastDay = page.locator('label:has-text("Past 24 hours")').first();
      if (await pastDay.isVisible({ timeout: 4000 })) {
        await pastDay.click();
        await humanDelay(600, 900);
        const applyBtn = page.locator('button:has-text("Show results"), button:has-text("Apply")').first();
        if (await applyBtn.isVisible({ timeout: 3000 })) {
          await applyBtn.click();
          await humanDelay(2500, 3500);
          logger.success('Date filter "Past 24 hours" applied.');
          return;
        }
      }
    }
    logger.warn('Date filter not available. Continuing without it.');
  } catch (err) {
    logger.warn(`Date filter skipped: ${err.message}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Expand "...more" links to get full post content
// ─────────────────────────────────────────────────────────────────────────────

async function expandAllPosts(page) {
  try {
    // Click all "...more" / "see more" buttons to reveal full post content
    const moreButtons = page.locator(
      'button.feed-shared-inline-show-more-text__see-more-less-toggle, ' +
      'button[aria-label*="see more"], ' +
      'span.see-more'
    );
    const count = await moreButtons.count();
    logger.info(`Expanding ${count} "see more" button(s)...`);
    for (let i = 0; i < count; i++) {
      try {
        await moreButtons.nth(i).click({ timeout: 2000 });
        await humanDelay(300, 600);
      } catch { /* skip if not clickable */ }
    }
  } catch (err) {
    logger.debug(`expandAllPosts: ${err.message}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN SCRAPE STRATEGY: Use Playwright evaluate to parse DOM directly
// This is much more resilient than CSS selectors for LinkedIn's changing HTML
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extracts all post data from the page using browser-side JS evaluation.
 * Returns array of { text, name, profileUrl } for each post found.
 */
async function extractPostsFromPage(page) {
  return await page.evaluate(() => {
    const results = [];

    // Try all known LinkedIn post container selectors (2024-2026)
    const containerSelectors = [
      // LinkedIn 2026 search results
      'div[data-view-name="search-entity-result-universal-template"]',
      // LinkedIn feed posts
      '.feed-shared-update-v2',
      '.occludable-update',
      // Generic article containers in search
      'li.reusable-search__result-container',
      // Fallback: any div with a data-urn containing "activity"
      'div[data-urn*="activity"]',
      'div[data-id*="activity"]',
    ];

    let containers = [];
    for (const sel of containerSelectors) {
      const found = Array.from(document.querySelectorAll(sel));
      if (found.length > 0) {
        containers = found;
        break;
      }
    }

    // If no containers found, scan for post-like divs by content pattern
    if (containers.length === 0) {
      // Try getting all substantial text blocks
      containers = Array.from(document.querySelectorAll(
        '[class*="update"], [class*="post"], [class*="feed"], [class*="search-result"]'
      )).filter(el => el.innerText && el.innerText.length > 100);
    }

    for (const container of containers) {
      try {
        const text = container.innerText || '';
        if (!text || text.length < 20) continue;

        // Extract name — try multiple approaches
        let name = 'Unknown Recruiter';
        const nameSelectors = [
          '[class*="actor__name"]',
          '[class*="author-name"]',
          '.update-components-actor__name',
          'span.t-bold',
          'a[href*="/in/"] span',
        ];
        for (const nSel of nameSelectors) {
          const el = container.querySelector(nSel);
          if (el && el.innerText.trim()) {
            name = el.innerText.trim().split('\n')[0];
            break;
          }
        }

        // Extract profile URL
        let profileUrl = '';
        const profileLink = container.querySelector('a[href*="/in/"]');
        if (profileLink) {
          profileUrl = profileLink.href.split('?')[0];
        }

        results.push({ text, name, profileUrl });
      } catch (e) { /* skip broken elements */ }
    }

    return results;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// FALLBACK STRATEGY: Extract emails from full page text
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Gets ALL visible text on the page and scans it for emails.
 * This is our last-resort fallback that always works regardless of HTML structure.
 */
async function extractEmailsFromFullPage(page) {
  logger.info('Running full-page text email scan (fallback strategy)...');

  const pageData = await page.evaluate(() => {
    // Get full page text
    const fullText = document.body.innerText || '';

    // Also get all anchor hrefs (profile links)
    const profileLinks = Array.from(
      document.querySelectorAll('a[href*="linkedin.com/in/"], a[href*="/in/"]')
    ).map(a => ({ href: a.href.split('?')[0], text: a.innerText.trim() }))
     .filter(a => a.href.includes('/in/'));

    return { fullText, profileLinks };
  });

  return pageData;
}

// ─────────────────────────────────────────────────────────────────────────────
// Process Posts → Build Recruiter Records
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Takes raw post data and builds structured recruiter records.
 * Filters out posts with no email.
 */
function buildRecruiterRecords(posts) {
  const records = [];
  const seen = new Set();

  for (const post of posts) {
    if (!hasEmail(post.text)) continue;

    const emails = extractEmails(post.text);
    for (const email of emails) {
      if (seen.has(email)) continue;
      seen.add(email);

      // Try to extract job title
      let jobTitle = 'Java Developer';
      const titleMatch = post.text.match(
        /([A-Za-z\s]+(?:Developer|Engineer|Architect|Consultant|Manager|Analyst|Lead))\b/i
      );
      if (titleMatch) jobTitle = titleMatch[0].trim();

      records.push({
        recruiter_name:   post.name || 'Unknown Recruiter',
        recruiter_email:  email,
        linkedin_profile: post.profileUrl || '',
        job_title:        jobTitle,
        post_content:     post.text.replace(/\n+/g, ' ').substring(0, 500),
        scraped_date:     new Date().toISOString(),
        email_sent:       'No',
      });

      logger.success(`✉️  Email found: ${email} (${post.name})`);
    }
  }

  return records;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Export: searchAndScrape
// ─────────────────────────────────────────────────────────────────────────────

async function searchAndScrape(page, keywords) {
  logger.step('STEP 2 — Search LinkedIn Posts & Extract Recruiter Emails');

  const searchTerms = keywords || CONFIG.searchKeywords;
  logger.info(`Search keywords: [${searchTerms.join(', ')}]`);
  logger.info(`Max pages: ${CONFIG.maxPages}`);

  const allRecruiters = [];
  const seenEmails    = new Set();

  const searchUrl = buildSearchUrl(searchTerms);
  logger.info(`Navigating to: ${searchUrl}`);

  await page.goto(searchUrl, { waitUntil: 'load', timeout: 30_000 });
  await humanDelay(CONFIG.delays.afterSearch, CONFIG.delays.afterSearch + 2000);
  await saveScreenshot(page, 'search_results');

  // Apply date filter
  await applyDateFilter(page);

  // ── Page loop ──────────────────────────────────────────────────────────────
  for (let pageNum = 1; pageNum <= CONFIG.maxPages; pageNum++) {
    logger.info(`\n📄 Scraping page ${pageNum} of ${CONFIG.maxPages}...`);

    // Scroll to load all infinite-scroll posts
    await scrollToLoadMore(page, CONFIG.scrollsPerPage);

    // Expand "see more" to get full post text
    await expandAllPosts(page);
    await humanDelay(CONFIG.delays.afterExpand, CONFIG.delays.afterExpand + 500);

    // ── Strategy 1: Extract from individual post containers ─────────────────
    logger.info('Strategy 1: Scanning post containers...');
    const posts = await extractPostsFromPage(page);
    logger.info(`Found ${posts.length} post container(s).`);

    let pageRecruiters = buildRecruiterRecords(posts);

    // ── Strategy 2: Full page text scan if Strategy 1 found nothing ─────────
    if (pageRecruiters.length === 0) {
      logger.info('Strategy 2: Full page text scan...');
      const { fullText, profileLinks } = await extractEmailsFromFullPage(page);

      if (hasEmail(fullText)) {
        const emails = extractEmails(fullText);
        logger.info(`Full page scan found ${emails.length} email(s).`);

        for (const email of emails) {
          if (seenEmails.has(email)) continue;

          // Try to find matching profile link
          const matchingProfile = profileLinks.find(p =>
            p.text && fullText.includes(p.text)
          );

          pageRecruiters.push({
            recruiter_name:   matchingProfile?.text || 'Unknown Recruiter',
            recruiter_email:  email,
            linkedin_profile: matchingProfile?.href || '',
            job_title:        'Java Developer',
            post_content:     `Email found via full page scan on page ${pageNum}`,
            scraped_date:     new Date().toISOString(),
            email_sent:       'No',
          });
          logger.success(`✉️  Email found (full page): ${email}`);
        }
      } else {
        logger.warn(`Page ${pageNum}: No emails found with either strategy.`);
        await saveScreenshot(page, `page${pageNum}_no_emails`);
      }
    }

    // ── Deduplicate and collect ──────────────────────────────────────────────
    for (const recruiter of pageRecruiters) {
      const key = recruiter.recruiter_email.toLowerCase();
      if (!seenEmails.has(key)) {
        seenEmails.add(key);
        allRecruiters.push(recruiter);
        logger.info(`Added: ${recruiter.recruiter_name} <${recruiter.recruiter_email}>`);
      } else {
        logger.warn(`Duplicate skipped: ${recruiter.recruiter_email}`);
      }
    }

    logger.info(`Page ${pageNum} done. ${pageRecruiters.length} new email(s) found.`);

    // ── Next page ────────────────────────────────────────────────────────────
    if (pageNum < CONFIG.maxPages) {
      // LinkedIn search uses "Next" button for pagination
      const nextBtn = page.locator(
        'button[aria-label="Next"], ' +
        'button:has-text("Next")'
      ).first();

      const hasNext = await nextBtn.isVisible({ timeout: 4000 }).catch(() => false);
      if (hasNext) {
        logger.info('Going to next page...');
        await nextBtn.click();
        await humanDelay(CONFIG.delays.betweenPages, CONFIG.delays.betweenPages + 2000);
      } else {
        logger.info('No next page button found. Done paginating.');
        break;
      }
    }
  }

  // ── Summary & Save ─────────────────────────────────────────────────────────
  logger.separator();
  logger.success(`Total unique recruiter emails found: ${allRecruiters.length}`);

  if (allRecruiters.length > 0) {
    await saveScreenshot(page, 'scrape_complete');
    const saved = await saveRecruiters(allRecruiters);
    logger.success(`${saved} new recruiter(s) saved to CSV.`);
  } else {
    logger.warn('No recruiter emails found. LinkedIn posts may not contain public email addresses.');
    logger.warn('Tip: Try searching for posts that explicitly mention "email" or "contact" keywords.');
  }

  return allRecruiters;
}

// ─────────────────────────────────────────────────────────────────────────────
// Standalone Runner
// ─────────────────────────────────────────────────────────────────────────────

if (require.main === module) {
  const { launchBrowserAndLogin } = require('./linkedinLogin');
  (async () => {
    let browser;
    try {
      const { browser: b, page } = await launchBrowserAndLogin();
      browser = b;
      await searchAndScrape(page);
    } catch (err) {
      logger.error('Scraper failed:', err.message);
      process.exit(1);
    } finally {
      if (browser) await browser.close();
    }
  })();
}

module.exports = { searchAndScrape };
