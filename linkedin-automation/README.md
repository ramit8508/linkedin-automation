# LinkedIn Automation — Internship Assignment (API 1)

> **Automated LinkedIn Job Post Scraper + Gmail Email Sender**
> Built with Node.js · Playwright · Nodemailer · CSV Writer

---

## 📋 Project Overview

This project automates the job application process for contract positions on LinkedIn.  
It performs the following workflow automatically:

1. **🔐 Logs into LinkedIn** using Playwright browser automation
2. **🔍 Searches LinkedIn posts** for "Java Developer" + "Contract" keywords
3. **📧 Extracts recruiter email IDs** from post content using Regex
4. **💾 Saves recruiter data** into a structured CSV file
5. **📤 Sends professional emails** automatically via Gmail SMTP with resume attached

---

## ✨ Features

| Feature | Description |
|---|---|
| LinkedIn Login | Automated Chromium browser login with human-like typing |
| CAPTCHA Detection | Detects security challenges and pauses for manual solving |
| Post Scraping | Scrolls through LinkedIn posts, extracts recruiter data |
| Email Regex | Finds both standard and obfuscated emails in post text |
| CSV Storage | Saves recruiter data with deduplication |
| Email Sending | Gmail SMTP via Nodemailer with HTML email template |
| Resume Attachment | Automatically attaches PDF resume to every email |
| Retry Logic | Retries failed logins and email sends automatically |
| Duplicate Prevention | Skips recruiters who've already been emailed |
| Error Screenshots | Saves screenshots on errors for debugging |
| Timestamped Logs | Color-coded, timestamped console output |
| CLI Keywords | Support for custom keywords via command line |

---

## 🏗️ Project Structure

```
linkedin-automation/
│
├── main.js                  ← Entry point — orchestrates all steps
├── linkedinLogin.js         ← Step 1: LinkedIn login automation
├── linkedinScraper.js       ← Step 2: Post search & email scraping
├── emailSender.js           ← Step 3: Automated Gmail email sending
│
├── utils/
│   ├── logger.js            ← Color-coded timestamped logger
│   ├── csvHelper.js         ← CSV read/write with deduplication
│   └── emailExtractor.js    ← Regex email extraction utility
│
├── data/
│   └── recruiters.csv       ← Auto-generated recruiter database
│
├── assets/
│   └── resume.pdf           ← ⚠️ Place YOUR resume here!
│
├── screenshots/             ← Auto-created for error diagnostics
│
├── .env                     ← Your credentials (NEVER commit this)
├── .env.example             ← Template for .env
├── .gitignore               ← Protects credentials from git
├── package.json
└── README.md
```

---

## ⚙️ Installation

### Prerequisites
- **Node.js** v18 or higher → [nodejs.org](https://nodejs.org/)
- **npm** (comes with Node.js)
- **Google Chrome** / Chromium (installed via Playwright)

### Step 1: Navigate to the project folder

```bash
cd "linkedin-automation"
```

### Step 2: Install dependencies

```bash
npm install
```

### Step 3: Install Playwright Chromium browser

```bash
npx playwright install chromium
```

### Step 4: Set up environment variables

```bash
# Copy the example file
copy .env.example .env   # Windows
cp .env.example .env     # Mac/Linux
```

Open `.env` and fill in your credentials (see Environment Setup below).

### Step 5: Add your resume

Place your resume PDF at:
```
assets/resume.pdf
```

---

## 🔐 Environment Setup

Edit the `.env` file with your credentials:

```env
# LinkedIn Login
LINKEDIN_EMAIL=your.email@gmail.com
LINKEDIN_PASSWORD=your_linkedin_password

# Gmail (IMPORTANT: Use App Password, NOT regular password)
GMAIL_EMAIL=your.gmail@gmail.com
GMAIL_APP_PASSWORD=xxxx xxxx xxxx xxxx

# Your name (appears in email signature)
SENDER_NAME=Your Full Name

# Resume location
RESUME_PATH=./assets/resume.pdf

# Search keywords (comma-separated)
SEARCH_KEYWORDS=Java Developer,Contract

# Settings
MAX_PAGES=3
HEADLESS=false
```

### 🔑 How to Create a Gmail App Password

> Gmail requires an **App Password** (not your regular password) for programmatic access.

1. Go to [myaccount.google.com](https://myaccount.google.com/)
2. Select **Security** → **2-Step Verification** (enable if not already)
3. Go to **App Passwords** (at bottom of 2-Step Verification page)
4. Select **App: Mail**, **Device: Windows Computer**
5. Click **Generate** → Copy the 16-character password
6. Paste it as `GMAIL_APP_PASSWORD` in your `.env` file

---

## 🚀 How to Run

### Run Full Automation (Recommended)
```bash
node main.js
```

### Run with Custom Keywords
```bash
node main.js "Java Developer" "Contract" "Remote"
```

### Run Individual Steps (for testing)
```bash
# Test LinkedIn login only
node linkedinLogin.js

# Test scraper only (must be logged in from prior run)
node linkedinScraper.js

# Test email sender only (reads from CSV)
node emailSender.js
```

---

## 📊 CSV Output

Recruiter data is saved to `data/recruiters.csv` with these columns:

| Column | Description |
|---|---|
| `recruiter_name` | Recruiter's display name from LinkedIn |
| `recruiter_email` | Extracted email address |
| `linkedin_profile` | Profile URL |
| `job_title` | Detected job title from post |
| `post_content` | First 500 chars of post text |
| `scraped_date` | ISO timestamp of scraping |
| `email_sent` | `Yes` or `No` — tracks email status |

---

## 📧 Email Template

**Subject:** `Application for Java Developer Contract Position`

**Body:**
```
Dear [Recruiter Name],

I hope you are doing well.

I came across your LinkedIn post regarding the Java Developer Contract 
opportunity. I am interested in applying for this position.

Please find my resume attached for your consideration.

Looking forward to hearing from you.

Best Regards,
[Your Name]
```

---

## 🔧 Troubleshooting

### ❌ Login fails / wrong password
- Double-check `LINKEDIN_EMAIL` and `LINKEDIN_PASSWORD` in `.env`
- Try logging in manually at linkedin.com first
- LinkedIn may have locked your account temporarily — wait 24h

### ❌ CAPTCHA appears
- The script will pause and prompt you to solve it manually in the browser
- You have 60 seconds to complete verification
- Set `HEADLESS=false` to see the browser

### ❌ No emails found in posts
- LinkedIn posts rarely contain direct email addresses (by design)
- Try different keywords: add "email" or "contact" to search terms
- Some recruiters write emails as "john at gmail dot com" — the extractor handles this
- Check the `screenshots/` folder to see what was found

### ❌ Gmail authentication failed
- Make sure you're using an **App Password**, not your regular Gmail password
- Enable 2-Factor Authentication on your Google account first
- Check that the App Password was copied correctly (no extra spaces)

### ❌ Resume file not found
- Make sure `resume.pdf` exists in the `assets/` folder
- Check `RESUME_PATH` in `.env` matches the actual file path

### ❌ playwright: command not found
- Run: `npm install playwright`
- Then: `npx playwright install chromium`

---

## 🔒 Security Notes

> **⚠️ IMPORTANT SECURITY WARNINGS:**

1. **Never commit your `.env` file to Git** — it's in `.gitignore` for this reason
2. **Use Gmail App Password** instead of your actual Gmail password
3. **LinkedIn credentials** are only stored locally in `.env`
4. **Rotate your passwords** after sharing or submitting this project
5. **Do not hardcode credentials** anywhere in the source code
6. For production use, consider using a secrets manager instead of `.env`

---

## ⚠️ LinkedIn Anti-Bot Warning

LinkedIn actively detects and blocks automation tools. This project includes several measures to reduce detection:

- **Human-like typing** with randomized per-character delays
- **Random delays** between actions (not perfectly timed)
- **`slowMo` mode** in Playwright (80ms between all actions)
- **Non-headless browser** by default (real visible browser)
- **User-Agent spoofing** to appear as a real Chrome browser
- **Limited scraping pages** per session (default: 3 pages)

**Despite these precautions:**
- LinkedIn may temporarily restrict your account if you scrape too aggressively
- Avoid running this script repeatedly within short time periods
- Start with `MAX_PAGES=1` and gradually increase
- LinkedIn's Terms of Service prohibit automated scraping — use responsibly

---

## 📦 Dependencies

| Package | Version | Purpose |
|---|---|---|
| `playwright` | ^1.44.0 | Browser automation |
| `dotenv` | ^16.4.5 | Environment variable loading |
| `nodemailer` | ^6.9.14 | Gmail SMTP email sending |
| `csv-writer` | ^1.6.0 | Writing CSV files |
| `csv-parse` | ^5.5.3 | Reading CSV files |

### Install All:
```bash
npm install playwright dotenv nodemailer csv-writer csv-parse
npx playwright install chromium
```

---

## 📝 npm Scripts

| Script | Command | Description |
|---|---|---|
| `npm start` | `node main.js` | Run full automation |
| `npm run install-browsers` | `npx playwright install chromium` | Install Chromium |
| `npm run test-login` | `node linkedinLogin.js` | Test login only |
| `npm run test-scraper` | `node linkedinScraper.js` | Test scraper only |
| `npm run test-email` | `node emailSender.js` | Test email sender only |

---

## 👨‍💻 Author

Built as an internship assignment demonstration project.  
Implements real-world automation patterns using Node.js and Playwright.

---

*Last updated: May 2026*
