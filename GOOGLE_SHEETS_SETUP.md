# Google Sheets Setup Guide

SCOUT uses the **Google Sheets API v4** with a Google Cloud **Service Account** so credentials stay strictly server-side and automated daily runs can sync leads unattended.

## Step 1: Create a Google Cloud Project & Enable Sheets API

1. Go to [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (e.g., `scout-lead-agent`).
3. Navigate to **APIs & Services → Library**, search for **Google Sheets API**, and click **Enable**.

## Step 2: Create a Service Account

1. Go to **APIs & Services → Credentials → Create Credentials → Service Account**.
2. Name it `scout-sheets-sync` and click **Create and Continue** (no project-wide IAM role is required).
3. Open the new service account, go to the **Keys** tab → **Add Key → Create new key → JSON**.
4. Save the downloaded JSON file securely (never commit it to Git).

## Step 3: Share Your Target Spreadsheet

1. Create or open your target Google Sheet.
2. Copy the **Spreadsheet ID** from its URL:
   `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`
3. Click **Share**, paste the `client_email` from your service account JSON (e.g., `scout-sheets-sync@your-project.iam.gserviceaccount.com`), and grant **Editor** access.

## Step 4: Configure Environment Variables

Add these to `.env.local`, Vercel Environment Variables, and GitHub Actions Secrets:

```env
GOOGLE_SERVICE_ACCOUNT_EMAIL=scout-sheets-sync@your-project.iam.gserviceaccount.com
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GOOGLE_SHEETS_SPREADSHEET_ID=your-spreadsheet-id
GOOGLE_SHEETS_WORKSHEET_NAME=SCOUT Leads
```

## Step 5: Verify in SCOUT

1. Open **Integrations** in the SCOUT dashboard.
2. Enter your Spreadsheet ID and Worksheet Tab Name, click **Save Sheet Settings**, then **Test Connection**.
3. SCOUT automatically creates the worksheet tab and writes the 22 header columns on first sync, matching rows by `Lead ID` (Column A) to avoid duplicate rows.

## Applicable Quotas

Google Sheets API v4 is free within standard limits: **300 read/write requests per minute per project** and **60 requests per minute per user**.
