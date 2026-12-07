# Portfolio Pulse

> **Status:** tested end to end with Gmail. The Outlook and Slack branches are built and covered by the automated tests, with live testing in progress. The Teams branch is included for Microsoft 365 work accounts and switched off by default.

**Messy project updates in, a weekly brief of the decisions leadership needs to make out.**
An n8n pipeline that reads status updates from **Gmail, Outlook and Slack** (with a Microsoft Teams branch ready for work accounts) in 8 different formats, uses a free open-source LLM to extract the facts, decides priority in plain code, and every Monday emails leadership the decisions they need to make (by deadline), the follow-ups, and a one-line status for every project.

![Sample weekly brief](docs/sample-brief.png)

*Sample output: rendered from the bundled demo data by the workflow's own scoring and email code, with the AI's wording taken from the test fixtures.*

## The problem

Anyone running a founder's office, PMO or chief of staff function knows the Monday scramble. Updates arrive as filled-in templates, HTML digests, rambling emails, reply chains, Excel trackers, Jira exports, meeting minutes and one-line replies from phones. Self-reported "green" is often stale or optimistic. Leadership doesn't need all of it. They need to know which few things need a decision from them, and why.

## What it does

1. **Ingests** updates every 5 minutes from a Gmail address, an Outlook inbox and a Slack channel (Teams ready for Microsoft 365 work accounts). Each source is normalised to one shape, so everything downstream is shared. Processed Gmail and Outlook emails are marked as read.
2. **Splits** each message into documents (body plus each attachment) and converts Excel and Word files to text.
3. **Extracts facts with an LLM**: owner, milestone, dates, slips, blockers, dependencies, key-person risk, decisions needed.
4. **Decides status in code**, from dates and signals. The colour written in an email is never trusted.
5. **Prioritises with transparent rules,** works out a decide-by date for each decision, flags work that has gone quiet, has the LLM word each line in plain English, and emails the brief every Monday at 07:30.

**What the brief looks like, top to bottom (deliberately lean):**
- **Headline:** "4 decisions needed, the first by Thu 10 Dec."
- **Decisions needed,** soonest deadline first, each with owner and decide-by date. The decide-by date is the earliest date that matters: a deadline stated in the update, or the milestone itself.
- **Follow-ups:** work that has gone quiet, naming the stalled item: "Check in with Lin Chen: Payment gateway integration (due 3 Jan) has had no update in 18 days."
- **Status by project:** one row per project, most pressing first, each opening with the situation in plain words: "**Missed deadline.** UAT sign-off missed on 6 Dec; 31 test cases still failing." or "**On track.** Supplier onboarding wave 2 due 21 Dec."

There are no Red/Amber/Green colours or status labels in the email. Status is still worked out internally to rank projects, but it never appears in the email.

## Design choices

- **The LLM extracts, code decides.** The model only turns text into structured facts. Status and scores come from deterministic rules, so every number in the brief can be traced and explained (each project carries its score breakdown).
- **Newest information wins.** Updates are merged per project by the date they describe. Quoted history in reply chains is dropped, archive sheets are skipped, and an old spreadsheet row can't overwrite a newer email.
- **"Worse than last time" is measured, not guessed.** Each project's previous status is recomputed as of its previous update, so a silent slide from Green to Red gets flagged.
- **It degrades gracefully.** If the LLM call for the brief fails, the email still goes out with rule-based lines.
- **It costs nothing to run.** The default is OpenAI's open-weight `gpt-oss-120b` on Groq's free tier, but any OpenAI-compatible endpoint works: OpenRouter free models, or a local model through Ollama. Free models get retired regularly, so the model name lives in one config line.

## Architecture

```mermaid
flowchart LR
  A1[Gmail] --> N[Normalise to one shape]
  A2[Outlook] --> N
  A3[Slack channel] --> N
  A4[Teams channel, optional] -.-> N
  N --> B[Split into documents]
  B -->|xlsx / docx| C[Unzip + XML to text]
  B -->|body / csv| D[HTML, quotes, CSV to text]
  C --> E[LLM: extract facts as JSON]
  D --> E
  E --> F[(Data Table: project_updates)]
  G[Every Monday 07:30] --> H[Merge per project, infer status, score]
  F --> H
  H --> I[LLM: words each decision and status line]
  I --> J[HTML brief by email]
```

## The 8 formats it handles

| # | Format | What makes it hard |
|---|---|---|
| 1 | Fixed `key: value` template | Easy case; Green is inferred from "Blockers: None", not stated |
| 2 | HTML table digest | Several projects in one email, initials-only owners, a "Not started" project |
| 3 | Informal free text (via **Outlook**) | No project ID, relative dates, "we were green last week" |
| 4 | Reply thread | The older quoted "on track" message must be ignored |
| 5 | Excel attachment | Header on row 4, an Archive sheet to skip, an old row superseded by a newer email |
| 6 | Jira-style CSV | Issue rows must roll up to projects; one project has silently gone stale |
| 7 | Word meeting minutes | Decisions buried in prose and a table inside an attachment |
| 8 | One-line message (via **Slack**) | Lowercase shorthand, a date slip, and a passing mention of another project |

## Status and scoring rules

**Status** (inferred, never copied): Red if a committed milestone passed unmet, a blocker threatens a milestone within 7 days, or the date slipped 14+ days. Amber if there is a blocker, open dependency, key-person risk, any slip, or no update for 14+ days. Otherwise Green. Projects can also be Not started or Done.

| Signal | Points |
|---|---|
| Red / Amber | +3 / +1 |
| Committed milestone overdue | +3 |
| Due within 7 days and not Green | +2 |
| Worse than at the previous update | +2 |
| No update for 14+ days | +2 |
| Risk flag (blocker, dependency, key person) | +2 |
| Decision needed from leadership | +1 |

On the bundled demo data the brief ranks Atlas (11), Cobalt (10) and Echo (10), with Gemini, Kestrel and Delta next in line. Ties go to whichever milestone is due sooner.

## Run it yourself

You need a recent n8n version with Data Tables (self-hosted Community Edition or n8n Cloud), a free LLM API key, and free accounts for the sources you want.

1. Import `workflow/portfolio-pulse.n8n.json` into n8n.
2. Create a Data Table named `project_updates` with five text columns: `doc_id`, `message_id`, `received_at`, `source`, `extraction_json`.
3. **Gmail:** add a credential to the Gmail nodes and replace `YOUR_EMAIL` in the trigger filter, **Build 8 Sample Emails** and **Brief Config**. Updates go to `YOUR_EMAIL+projects@gmail.com`, so no Gmail filters are needed.
4. **LLM:** add a Header Auth credential (`Authorization: Bearer <key>`) to both LLM nodes. Set the endpoint and model in **Ingest Config** and **Brief Config**.
5. **Outlook:** create a free Outlook.com account just for this project, connect it on **New Outlook Email**, and put its address in **Build 8 Sample Emails**.
6. **Slack:** create a free workspace and a `#project-updates` channel, create a Slack app with a bot token (scopes `channels:history`, `channels:read`, `chat:write`), invite the bot to the channel, and select the channel in **Get Slack Messages** and **Post Sample to Slack**.
7. **Teams (optional):** Teams APIs only work with work or school Microsoft 365 accounts. Enable the three Teams nodes, connect, and pick the team and channel.
8. Publish the workflow, run **Send Demo Emails** (6 samples to Gmail, 1 to Outlook, 1 to Slack), wait a few minutes for ingestion, then run **Run Brief Now**.

Don't want Outlook or Slack? Set `USE_OUTLOOK` or `USE_SLACK` to `false` in **Build 8 Sample Emails**, and those samples go to Gmail instead.

The samples use dates relative to today, so the demo produces the same brief whenever you run it.

## Tests

```bash
npm test
```

Runs every Code node outside n8n against the 8 sample emails and real Excel and Word files: format parsing, quote stripping, archive-sheet skipping, ID mapping, merging, status inference, scoring and rendering, including the fallback when the LLM is unavailable. The tests cover the deterministic logic; LLM extraction quality depends on the model you choose.

To change a Code node, edit the file in `src/` and run `npm run build` to regenerate the workflow.

## Limitations and next steps

- PDFs and images are not parsed yet.
- Project matching uses a small registry of IDs and aliases; unknown projects are tracked by name.
- Slack attachments aren't read yet (Gmail and Outlook attachments are).
- Next: posting the brief to Slack or Teams, a live dashboard via webhook, and per-field confidence so low-certainty extractions get flagged for a human.

---

Built by Smridhi Luthra. All projects, people and companies in the demo data are fictional.
